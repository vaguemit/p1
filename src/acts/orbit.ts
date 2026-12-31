import * as THREE from "three";
import { docking } from "./docking";
import { DRIVE, HULL, loadEndurance, passage } from "./endurance";
import { engines } from "./plume";
import { quicken, spin } from "./spin";
import { loadRanger } from "./ranger";
import { AHEAD, CUT, FREE, separation } from "./separation";
import { ADRIFT, ARRIVED, DISTANT, HOMEWARD, orbitTime, type ActFactory } from "@/stage/types";
import { Grade, NOISE, STARS, clamp, disposeAll, eachMesh, lerp, lightFrom, loadLocal, bake, makeRenderer, ramp } from "./kit";

// Film plane coordinates in units of focal length. Keeping the star grid in
// angular space lets the camera roll without resampling a low-res sky map.
const sky = /* glsl */ `
  varying vec2 film;
  uniform float progress;
  uniform vec2 gate;
  mat2 turn(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c,s,-s,c);
  }
  float stars(vec2 q) {
    vec2 cell = floor(q);
    float seed = h21(cell);
    vec2 delta = fract(q) - .25 - .5*vec2(h21(cell+21.),h21(cell+9.));
    float width = max(.054, .52*length(fwidth(q)));
    return smoothstep(.89,1.,seed) * exp(-dot(delta,delta)/(width*width))
           * min(1.,.006/(width*width)) * (1.+5.*pow(seed,65.));
  }
`;

/** Where the sun stands in the orbit and docking shots. */
const SUN = new THREE.Vector3(-.62,.50,-.55).normalize();
/** Over the Ranger it stands low ahead of us, and in front of the whole ship it is over our shoulder. */
const AHEAD_SUN = new THREE.Vector3(.70,.20,-.62).normalize(), SHOULDER = new THREE.Vector3(-.55,.42,.72).normalize();
/** Scroll marks: the launch vehicle, the flight across, over the Ranger's back, the docking, the whole ship, and home behind it. */
const LEGS = [0,.31,.432,.55,.838,.92,1];

// Earth fixed beneath the craft, so it moves past properly as the camera turns.
// The ocean highlights, grazing atmospheric path and cloud sheet all use the same surface normal.
const horizon = /* glsl */ `
  uniform mat3 look;
  uniform vec3 sun; uniform float away, glare;
  vec3 night(vec3 d) {
    float s = max(dot(d,sun),0.);
    return vec3(.0012,.0019,.0035) + vec3(.79,.9,1.)*(.55*star(d,58.) + .30*star(d.zxy,121.))*(1.-.9*glare)*(1.-.5*smoothstep(20.,60.,away))
      + glare*(vec3(1.,.93,.82)*(smoothstep(.99972,.99986,s)*16. + pow(s,1800.)*2.6) + vec3(.62,.70,1.)*(pow(s,130.)*.22 + pow(s,22.)*.03));
  }
  vec3 landscape(vec2 uv) {
    vec3 dir = look*normalize(vec3(uv,-1.));
    vec3 center = vec3(0.,-away,0.);
    float along = dot(center,dir);
    float hit = 1. - dot(center,center) + along*along;
    if (along < 0.) return night(dir);
    float below = smoothstep(0.,.30,along); // the glow thins out before the line of sight leaves the air
    vec3 n = dir*(along-sqrt(max(0.,hit))) - center;
    float day = smoothstep(-.12,.78,dot(n,sun));
    vec3 blue = vec3(.062,.34,.89);
    float whole = step(1.2,away); // the globe seen entire has room for whole weather systems
    float haze = exp(-abs(hit)*72.);
    vec3 air = blue*(haze*1.5 + .12*exp(-abs(hit)*15.));
    if (hit < -.004) return night(dir) + air*(mix(.1,.035,whole)+day)*below*(1.+1.4*whole);
    vec2 st = n.xz * mix(9.,10.5,whole) + vec2(3.,progress*2.2);
    float weather = fbm(st);
    vec2 warp = st + vec2(weather,fbm(st+13.))*.64;
    float near = smoothstep(7.,2.6,away); // from far off the finest cloud is smaller than a pixel
    float cloud = fbm(warp*4.4) + mix(.29,.20,whole)*mix(.48,fbm(warp*36.),near) + weather*.28;
    float cover = smoothstep(.65+.03*whole,.95+.15*whole,cloud);
    float coast = whole*smoothstep(.535,.575,fbm(n.xz*3.4+vec2(11.7,6.4)) + .10*(fbm(n.xz*31.)-.5));
    float spec = pow(max(0.,dot(reflect(dir,n),sun)),42.);
    vec3 sea = vec3(.009,.068,.155) + vec3(.58,.7,.83)*spec;
    sea = mix(sea,mix(vec3(.10,.115,.075),vec3(.29,.225,.15),fbm(st*2.6)),coast*.85);
    vec3 surface = mix(sea,vec3(.73,.8,.86)*cloud,cover);
    surface = mix(surface,blue*.82,exp(-max(hit,0.)*5.));
    surface *= .019+1.42*day;
    return mix(night(dir),surface,smoothstep(-.003,.003+.004*away*whole,hit)) + air*(mix(.1,.035,whole)+day)*(1.+.9*whole);
  }
`;

// Bake the galactic plane once. Mip filtering integrates stars that would
// otherwise shimmer when the lens compresses an entire sky into its rim.
async function makePanorama(renderer: THREE.WebGLRenderer, height: number) {
  const target = new THREE.WebGLRenderTarget(height*2,height,{
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 film;
      void main(){ film=position.xy; gl_Position=vec4(film,0.,1.); }
    `,
    fragmentShader: `
      #define OCT 5
      ${NOISE}
      ${sky}
      void main() {
        vec2 q = film * vec2(3.141593,1.570796);
        float clouds = fbm(q*5.5+3.);
        vec2 wisps = q + .043*vec2(clouds,fbm(q*14.));
        float detail = fbm(wisps*43.) + .32*fbm(q*171.);
        float dust = smoothstep(.31,.83,clouds*.62+detail*.47);
        float lat = abs(q.y+.08*(clouds-.5));
        float core = exp(-abs(q.x)*1.45);
        float belt = exp(-lat*6.) + 1.3*exp(-lat*23.);
        float lanes = .14+.86*smoothstep(.035,.091,abs(wisps.y+.125*(detail-.61)));
        vec3 nebula = mix(vec3(.18,.36,.68),vec3(1.,.57,.24),core);
        vec3 gas = nebula * (.009+.78*dust*dust)*belt*lanes*(.25+core);
        // Inclined spiral disk, with paired leading dust lanes and a warm
        // bulge. The angular pattern loses contrast below one pixel.
        vec2 disk = turn(.14)*q*vec2(1.,2.95);
        float radius = length(disk);
        float phase = 2.*atan(disk.y,disk.x)-5.7*log(.044+radius)+1.3*(detail-.5);
        float arms = pow(.5+.5*cos(phase),3.)*smoothstep(.02,.075,radius);
        float lane = .48+.52*smoothstep(-.6,.3,sin(phase+.8)+.5*dust);
        vec3 newborn = mix(vec3(.16,.32,.74),vec3(.81,.69,.56),detail);
        gas *= .64+.34*lane;
        gas += newborn*arms*exp(-radius*3.8)*(.22+1.3*dust);
        gas += vec3(1.,.74,.43)*exp(-radius*9.)*(.3+1.7*dust)*lane;
        gas += vec3(1.8,1.48,1.05)*exp(-radius*44.);
        float starfield = stars(q*32.)*.69 + stars(q*75.)*(.55+1.7*belt);
        vec3 specks = mix(vec3(.59,.77,1.),vec3(1.,.86,.64),clouds)*starfield;
        vec3 radiance = vec3(.001,.0017,.003)+gas+specks;
        gl_FragColor = vec4(sqrt(radiance*.25),1.);
      }`,
  }));
  quad.frustumCulled = false;
  await bake(renderer,target,quad);
  return target;
}

// Angular deflection approximates a spherical throat: rays on either side
// wrap in opposite directions near the critical impact parameter b=1.
const throat = /* glsl */ `
  uniform sampler2D panorama; uniform float distant; // 1 far away among the stars, 0 close by
  uniform float roll, arrive; // the ship's own turn while we ride on it; 0..1 over the arrival in the far system
  // The collapsed star that lights the new system, still far off: its shadow, the light bent over it, and the disk edge-on.
  // A small painted likeness for this one distant view. The real one has its own chapter.
  vec3 pit(vec2 q, vec3 behind) {
    q = turn(.16)*q; float r = max(length(q),.001), px = fwidth(r), beam = 1.-.5*q.x/r;
    vec3 c = behind*smoothstep(1.-px,1.+px,r);
    float grain = .7+.6*vn(vec2(r*13.,2.));
    float over = smoothstep(1.03,1.18,r)*(1.-smoothstep(1.22,1.95,r))*(.62+.38*q.y/r);
    c += vec3(1.,.70,.40)*over*beam*grain*.95 + vec3(1.,.86,.66)*exp(-pow((r-1.05)/max(.04,px),2.))*beam*1.3;
    float e = length(q*vec2(1.,11.)), sheet = smoothstep(1.35,1.7,e)*(1.-smoothstep(2.0,4.6,e));
    c = mix(c, vec3(1.35,.98,.60)*beam*(.7+.6*vn(vec2(e*7.,5.))), min(1.,sheet*1.25));
    return c + vec3(1.,.66,.36)*.030/(1.+r*r*.5);
  }
  uniform vec4 touch; // where the ship meets the mouth, its size on the film, how strongly
  vec3 universe(vec3 ray) {
    vec2 uv = vec2(atan(ray.x,ray.z)*.15915494,asin(clamp(ray.y,-1.,1.))*.31830989)+.5;
    vec2 dx=dFdx(uv), dy=dFdy(uv);
    dx.x-=round(dx.x); dy.x-=round(dy.x);
    vec3 c=textureGrad(panorama,uv,dx,dy).rgb;
    return 4.*c*c;
  }
  vec3 landscape(vec2 uv) {
    float align = smoothstep(0.,.74,progress);
    float exitPhase = smoothstep(.78,1.,progress);
    vec2 xy=uv-mix(vec2(.19*gate.x,-.04)*(1.-align),vec2(-.04*gate.x,-.20*gate.y),step(.001,distant));
    vec2 ripple=uv-touch.xy;
    float rings=length(ripple)/touch.z, swell=touch.w*exp(-.30*rings*rings)*sin(rings*5.2+touch.w*9.);
    float angularRadius=atan(min(gate.x,gate.y)*.43*mix(1.,.085+.05*(1.-distant),step(.001,distant)));
    float distanceToCenter=mix(1./sin(angularRadius),1.,smoothstep(-.06,.84,progress*progress*1.12));
    // the ripple stays inside the mouth, so its edge keeps a perfect circle
    xy+=ripple*swell*.12*(1.-smoothstep(.45,.85,distanceToCenter*length(xy)));
    float r=length(xy);
    vec2 radial=xy/max(r,.000001);
    float theta=atan(r);
    float b=distanceToCenter*sin(theta);
    float delta=b-1.;
    float pixel=max(fwidth(b),.00005);
    float gap=max(abs(delta),pixel);
    float winding=log(1.+.19/gap);
    float outside=theta-.39*winding/max(b,1.);
    vec3 nearRay=vec3(radial*sin(outside),cos(outside));
    nearRay.xy=turn(.37+progress*.16+roll)*nearRay.xy;
    nearRay.yz=turn(-.175)*nearRay.yz;
    nearRay.xz=turn(-1.34)*nearRay.xz;
    float inside=mix(1.02*asin(min(b,1.))+.92*b*winding,theta,exitPhase);
    vec3 farRay=vec3(radial*sin(inside),cos(inside));
    farRay.xy=turn(-.63+.93*progress*progress+roll)*farRay.xy;
    farRay.yz=turn(.16-.25*align)*farRay.yz;
    farRay.xz=turn(.43-.51*align+.19*exitPhase)*farRay.xz;
    vec3 nearSky=universe(nearRay)*.31;
    if(distant>0.){ float lum=dot(nearSky,vec3(.33)); nearSky*=smoothstep(.010,.12,lum)*.9+.05; }
    vec3 farSky=universe(farRay)*(1.43-.55*exitPhase);
    if(distant>0.) farSky*=.62;
    // Deep space beyond: only the brightest gas survives, burnt orange, thinning to black.
    float glow=dot(farSky,vec3(.3,.5,.2));
    farSky*=mix(vec3(1.),vec3(1.14,.80,.55)*smoothstep(.015,.42,glow)*(1.-.35*exitPhase),mix(.72,.94,exitPhase));
    float lens=1.-smoothstep(-pixel,pixel,delta);
    // Reflect the *near* environment around the actual ray/sphere contact
    // normal. Keep this independent of the more distant transmitted disk.
    float cosine=sqrt(max(0.,1.-b*b));
    vec3 incident=normalize(vec3(xy,1.));
    vec3 normal=vec3(radial*cos(theta)*b,-sin(theta)*b)-incident*cosine;
    vec3 reflected=reflect(incident,normal);
    reflected.xy=turn(.37+progress*.16+roll)*reflected.xy;
    reflected.yz=turn(-.175)*reflected.yz;
    reflected.xz=turn(-1.34)*reflected.xz;
    float fresnel=(.044+.86*pow(1.-cosine,2.3))*(1.-exitPhase);
    vec3 shine=universe(reflected)*vec3(.40,.46,.58);
    farSky=mix(farSky,shine,fresnel);
    float bevel=pow(min(b,1.),4.)*(1.-exitPhase);
    farSky+=vec3(.004,.011,.022)*bevel*(.72+.48*radial.y);
    vec3 col=mix(nearSky,farSky,lens);
    // Dispersion stays on the caustic, less than two pixels per channel.
    float width=max(.0022,pixel);
    vec3 offset=vec3(-1.,0.,1.)*min(1.35*pixel,.003);
    vec3 caustic=exp(-abs(delta+offset)/width)*(.003/width);
    float shape=.22+pow(abs(dot(radial,turn(progress*.55)*vec2(.84,.54))),8.);
    col+=vec3(.65,.81,1.)*shape*(caustic+.14*exp(-gap*34.));
    // Tangentially stretched spark images follow the radial deflection
    // through the Einstein ring. Pixel footprints soften distant arcs.
    vec2 rotated=turn(.4+progress*.38)*radial;
    float arcWidth=max(fwidth(outside),.003);
    float arc=exp(-abs(outside-.012)/arcWidth)*.003/arcWidth;
    col+=vec3(.35,.60,1.)*touch.w*lens*(.10*exp(-.9*rings*rings)+.10*max(0.,swell));
    col+=vec3(1.,.84,.61)*arc*pow(abs(rotated.x),13.)*(1.-lens);
    // Past the mouth its rim is still behind the lens: starlight drawn out into long arcs along the foot of the picture.
    if (exitPhase > 0.) {
      vec2 bow=uv-vec2(-.06*gate.x,gate.y*1.15); float reach=length(bow), at=atan(bow.x,-bow.y);
      float track=reach*150., row=floor(track), seed=h21(vec2(row,7.)), start=(h21(vec2(row,3.))-.5)*1.7, span=.10+.42*h21(vec2(row,11.));
      float thread=exp(-pow((fract(track)-.5)/max(.22,.6*fwidth(track)),2.))*step(.60,seed)*smoothstep(span,span*.35,abs(at-start));
      float band=smoothstep(1.62,1.74,reach/gate.y)*smoothstep(2.12,1.92,reach/gate.y);
      col+=mix(vec3(.55,.70,1.),vec3(1.,.74,.48),h21(vec2(row,5.)))*thread*band*exitPhase*(.05+.34*pow(seed,9.));
      col+=vec3(.34,.40,.52)*exitPhase*.10*exp(-pow((reach/gate.y-1.80)/.035,2.))*smoothstep(1.,.2,abs(at));
    }
    if (exitPhase > 0.) {
      vec2 q = (uv-vec2(-.20*gate.x,mix(.72,.56,smoothstep(.6,1.3,gate.x/gate.y))*gate.y))/(.062*min(gate.y,gate.x*1.3));
      col *= 1.-.62*arrive;
      if (dot(q,q) < 900.) col = mix(col,pit(q,col),smoothstep(.25,.8,exitPhase));
    }
    // A blue limb rolls into the lower left on the far side of the lens.
    if (progress > .84) {
      float reveal = smoothstep(.84,1.,progress);
      vec2 disk = (uv + vec2(.46*gate.x,gate.y*(3.4-1.45*reveal)))/(1.69*gate.y); float px = fwidth(disk.y);
      float h = 1.-dot(disk,disk);
      if(h > -.10) {
        vec3 N = vec3(disk,sqrt(max(0.,h)));
        // a world of one shallow sea: slate water under long grey fronts, lit low from the disk behind us
        vec2 at = vec2(atan(N.x,N.z+.35)*1.7,N.y*2.3+.25*N.x), warp = vec2(fbm(at*2.4+4.),fbm(at*2.4+11.));
        float front = fbm(at*vec2(2.2,5.)+warp*2.6), torn = fbm(at*vec2(9.,19.)+warp*7.), cloud = smoothstep(.40,.72,front*.68+torn*.40);
        vec3 S = normalize(vec3(.42,.80,.10)); float sunlit = smoothstep(-.06,.85,dot(N,S));
        vec3 sea = mix(vec3(.018,.042,.062)+vec3(.55,.52,.46)*pow(max(dot(reflect(vec3(0.,0.,-1.),N),S),0.),18.)*.5,vec3(.56,.57,.57)*(.55+.6*torn),cloud)*(.012+1.05*sunlit);
        float rim = pow(1.-N.z,3.2);
        sea += vec3(.30,.42,.52)*rim*sunlit*.55;
        float edge = smoothstep(-px,px,h);
        col = mix(col*(1.-.75*exp(-max(-h,0.)*26.)),sea,edge) + vec3(.34,.48,.60)*exp(-abs(h)*mix(60.,34.,edge))*(.10+.75*smoothstep(-.2,.9,dot(normalize(disk),S.xy)));
      }
    }
    return col;
  }
`;

const disposeAround = (scene: THREE.Scene) => eachMesh(scene, (mesh, mat) => { mesh.geometry.dispose(); mat.dispose(); });

const FILM = `
  varying vec2 film;
  void main(){ film=position.xy; gl_Position=vec4(film,1.,1.); }
`;
/** A full-screen sky drawn behind everything. */
function backdrop(uniforms: Record<string, THREE.IUniform>, octaves: number, code: string) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, vertexShader: FILM,
    fragmentShader: `#define OCT ${octaves}
      ${NOISE}${STARS}
      ${sky}
      ${code}
      void main() {
        gl_FragColor=vec4(landscape(film*gate),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}
/** Bright balls around the craft, for their metal to reflect. */
async function surround(renderer: THREE.WebGLRenderer, scene: THREE.Scene, balls: [number,number,THREE.Vector3,number][]) {
  const around = new THREE.Scene();
  for (const [color,power,at,r] of balls) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r,24,16),new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(power)}));
    ball.position.copy(at);
    around.add(ball);
  }
  await lightFrom(renderer,scene,around,.02);
  disposeAround(around);
}

/** Rocket reaches orbit, the Ranger lets go of it, flies to the turning Endurance and docks. */
export const createOrbit: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas,tier), grade = new Grade(renderer,tier);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42,1,.5,3000);
  const gate = new THREE.Vector2(), progress = { value: 0 }, look = { value: new THREE.Matrix3() };
  const warmth = new THREE.Color(0xfff4de), chill = new THREE.Color(0xeaf1ff);
  const key = new THREE.DirectionalLight(0xfff4de,5.1), bounce = new THREE.DirectionalLight(0x9cc4ff,1.7), middle = new THREE.Object3D();
  const up = new THREE.Vector3(0,-1,0);
  key.target = bounce.target = middle;
  let dock: ReturnType<typeof docking> | undefined, first: ReturnType<typeof separation> | undefined;
  const uT = { value: 0 }, zed = new THREE.Vector3(0,0,1), lamp = tier.name === "low" ? undefined : new THREE.PointLight(0xffffff,0,20,1.7);
  let drive: ReturnType<typeof engines> | undefined, shot = 0;
  let p = 0, alone = 0, lost = 0, pixels = 720, beat = false, take = -1, narrow = 0;
  const movers: { body: THREE.Object3D; r: number }[][] = [[],[],[],[]];
  const sun = { value: SUN }, away = { value: 1.085 }, glare = { value: 0 }, eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const right = new THREE.Vector3(), over = new THREE.Vector3(), ahead = new THREE.Vector3(), limb = new THREE.Vector3(), turned = new THREE.Matrix4();
  scene.add(backdrop({ gate: { value: gate }, progress, look, sun, away, glare }, tier.name === "high" ? 6 : tier.name === "mid" ? 4 : 3, horizon));
  const zoom = (fov: number) => {
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const half = Math.tan(THREE.MathUtils.degToRad(fov/2));
    gate.set(half*cam.aspect,half);
  };
  return {
    async load(report) {
      const assets = Promise.all([loadLocal("idss"), loadRanger(tier), loadEndurance(tier)] as const);
      grade.prepare(scene,cam);
      const [port,{ model: ranger },station] = await assets;
      first = separation(scene,{ ranger: ranger.clone(), endurance: station.clone() },tier,lamp);
      dock = docking(scene,{ lander: ranger, station, port: port?.model ?? null },tier);
      drive = engines(DRIVE,uT);
      dock.station.add(drive.root);
      eachMesh(first.ship,(mesh,mat) => { if (!mat.transparent) mesh.castShadow = mesh.receiveShadow = true; });
      movers[0] = [{ body: first.ship, r: 7 },{ body: first.stage, r: 17 }];
      movers[1] = [{ body: first.ship, r: 8 }];
      movers[2] = [{ body: dock.lander, r: 7 }];
      movers[3] = [{ body: dock.lander, r: 7 },{ body: dock.rig, r: 32 }];
      // a hard sun, and the sunlit Earth filling everything below
      await surround(renderer,scene,[[0xfff1da,26,SUN.clone().multiplyScalar(40),3.2],[0x4f8fd8,.62,new THREE.Vector3(0,-62,0),47]]);
      scene.environmentIntensity = .75;
      if (lamp) scene.add(lamp);
      scene.add(middle,key,bounce,new THREE.AmbientLight(0xaabbdd,.10));
      if (tier.name !== "low") {
        renderer.shadowMap.enabled = key.castShadow = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        key.shadow.mapSize.setScalar(tier.name === "high" ? 2048 : 1024);
        Object.assign(key.shadow.camera,{ near: 48, far: 132 });
        key.shadow.normalBias = .045;
        key.shadow.bias = -.0002;
      }
      report(.85);
      grade.reach = 2.2;
      grade.u.uBloom!.value = .2;
      grade.u.uGrain!.value = .009;
      grade.u.uVignette!.value = .32;
      // every shot's materials have to be ready before the first of them starts
      first.update(FREE+.03,0,cam,pixels);
      first.far.visible = dock.rig.visible = true;
      first.warm();
      drive.warm();
      await grade.warm(scene,cam);
      report(1);
    },
    setProgress(x) { p = orbitTime(x); alone = clamp((x-HOMEWARD)/(ADRIFT-HOMEWARD)); lost = clamp((x-ADRIFT)/(1-ADRIFT)); },
    resize(w,h) {
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      pixels = h*tier.dpr;
      cam.aspect = w/h;
      narrow = clamp((1.25-cam.aspect)/.75);
      cam.updateProjectionMatrix();
      zoom(cam.fov);
    },
    frame(_dt,t) {
      if (!first || !dock) return;
      const next = Math.max(0, LEGS.findIndex((_,i) => p < LEGS[i+1]!)), leg = p >= 1 ? 5 : next, k = clamp((p-LEGS[leg]!)/(LEGS[leg+1]!-LEGS[leg]!));
      const shown = lost > 0 ? 6 : leg;
      if (shown !== take) { take = shown; beat = false; grade.cut(); grade.movers = movers[Math.min(leg,3)]!; }
      // the two flights and the docking keep the clock they were staged on
      const q = leg === 0 ? AHEAD*k*.99999 : leg === 1 ? AHEAD+(CUT-AHEAD)*k*.99999 : leg === 2 ? CUT : leg === 3 ? CUT+(1-CUT)*k : 1;
      zoom(leg === 5 ? lerp(34,46,narrow) : 42);
      progress.value = q;
      const centre = first.update(q,t,cam,pixels);
      let range = dock.update(q,cam,t,pixels);
      uT.value = t;
      if (leg === 3 && dock.shot(q) !== shot) { shot = dock.shot(q); grade.cut(); }
      // The last shot runs on past the docking's clock. In screen heights of scroll, from 0 to 1.
      const leave = leg === 5 ? (k*(1-LEGS[5]!)*860 + alone*125) / ((1-LEGS[5]!)*860 + 125) : 0;
      // The main engines light while the whole wheel is in view, and drive it away from home until home is small.
      const push = leg === 4 ? ramp(k,.42,.62) : leg === 5 ? 1-ramp(leave,.80,.88) : 0;
      drive?.set(push, leg === 4 ? ramp(k,.36,.62) : Math.max(push,.8*(1-ramp(leave,.80,1))*(leg === 5 ? 1 : 0)));
      sun.value = leg === 2 ? AHEAD_SUN : leg === 4 ? SHOULDER : SUN;
      glare.value = leg === 2 ? 1 : 0;
      away.value = 1.085;
      if (centre) middle.position.copy(centre); else middle.position.set(0,0,leg === 2 ? 27 : leg === 4 ? -8 : 1);
      if (leg === 2) {
        // Along the Ranger's flank with the sun in the lens, then up over its back to the ship it is bound for.
        const e = k*k*(3-2*k);
        eye.set(lerp(-7.4,-4.9,e),lerp(1.15,3.7,e),lerp(31.6,38.6,e));
        aim.set(lerp(.4,.6,e),lerp(.95,-.4,e),lerp(26.2,14,e));
        cam.position.copy(eye).sub(aim).multiplyScalar(1+.75*narrow).add(aim);
        cam.lookAt(aim);
        cam.rotateZ(lerp(.05,.24,e));
        range = 0;
      } else if (leg === 4) {
        // The whole wheel, turning against nothing.
        eye.set(lerp(-30,-22,k),lerp(-45,-50,k),lerp(58,62,k)).multiplyScalar(1+.9*narrow);
        cam.position.copy(eye);
        cam.lookAt(aim.set(lerp(-7,-4,k)*(1-narrow),0,-9));
        cam.rotateZ(.2);
        range = 0;
      } else if (lost > 0) {
        // The engines are cold. It has just gone by, close enough to fill the picture, and the turning wheel falls away
        // from us into an empty sky until it is one more point among the stars.
        const e = lost*lost*(3-2*lost);
        away.value = 60;
        cam.rotation.set(lerp(.20,.12,e),lerp(-.30,-.16,e),lerp(-.34,.10,e));
        // Most of the going is done early. After that it is small, and only slowly smaller.
        const far = 118*Math.pow(17,1-Math.pow(1-lost,1.6))*lerp(1,1.25,narrow);
        const across = lerp(-.30,.26,ramp(lost,0,.8))*(1-.7*narrow), high = lerp(-.16,.20,ramp(lost,.05,.9));
        cam.position.set(-across*gate.x,-high*gate.y,1).multiplyScalar(far).applyQuaternion(cam.quaternion);
        range = 0;
      } else if (leg === 5) {
        // Home fills the left of the picture and the ship is small beside it, its exhaust towards the Earth. Then it flies:
        // we keep up with it, it draws nearer, still turning, and home shrinks behind it to a bright marble.
        const s = leave*leave*(3-2*leave);
        quicken(3.2);
        away.value = 1.5*Math.pow(11,s);
        const off = lerp(Math.asin(1/away.value) - .17*lerp(1,-.08,narrow), lerp(.29,.115,narrow), ramp(leave,.05,.72)), c = Math.cos(off), z = Math.sin(off);
        eye.set(.42,0,-.91).normalize();
        ahead.set(0,-c,0).addScaledVector(eye,z);
        right.set(0,z,0).addScaledVector(eye,c);
        over.crossVectors(right,ahead);
        limb.copy(eye).addScaledVector(over,.36).normalize();
        sun.value = limb;
        cam.quaternion.setFromRotationMatrix(turned.makeBasis(right,over,ahead.negate()));
        cam.rotateX(lerp(0,lerp(.055,.10,narrow),ramp(leave,.15,.9)));
        // It comes up past us to its nearest, then goes on ahead into the dark.
        const far = Math.exp(lerp(lerp(Math.log(640),Math.log(205),ramp(leave,0,.60)),Math.log(560),ramp(leave,.62,1)))*lerp(1,1.35,narrow);
        const across = lerp(lerp(.52,.30,ramp(leave,0,.55)),.44,ramp(leave,.62,1))*lerp(1,.75,narrow), high = lerp(.02,.16,ramp(leave,.1,.7));
        cam.position.set(-across*gate.x,-high*gate.y,1).multiplyScalar(far).applyQuaternion(cam.quaternion);
        range = 0;
      }
      // the drift ends two kilometres off
      const depth = lost > 0 ? 16000 : 3000;
      if (cam.far !== depth) { cam.far = depth; cam.near = lost > 0 ? 4 : .5; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      grade.shine(cam,sun.value,0,leg === 2 ? .022 : 0);
      look.value.setFromMatrix4(cam.matrixWorld);
      (leg === 5 ? (lost > 0 ? key.position.set(-.86,.42,.30) : key.position.set(-.35,.45,.82)).applyQuaternion(cam.quaternion) : key.position.copy(sun.value)).applyAxisAngle(zed,leg === 3 && dock.riding(q) ? spin() : 0).multiplyScalar(90).add(middle.position);
      bounce.position.copy(middle.position).add(up);
      bounce.intensity = leg >= 4 ? .5*(1-.8*leave)*(1-lost) : 1.7;
      // out here there is one hard, cold light and nothing to soften it
      const cold = ramp(lost,0,.35);
      key.color.copy(warmth).lerp(chill,cold);
      key.intensity = 5.1 + 4.4*cold;
      scene.environmentIntensity = lost > 0 ? lerp(.30,.05,cold) : .75;
      middle.updateMatrixWorld();
      grade.u.uFade!.value = 0;
      // the lens settles on the seal as the craft meet
      grade.u.uFocus!.value = range || 100;
      grade.u.uAperture!.value = range ? .09*ramp(q,.76,.86)*(1-ramp(q,.95,.99)) : 0;
      // The map covers only what is close, for finer edges.
      const span = take === 0 ? (q < .17 ? 26 : 17) : take < 3 ? 10 : take === 3 ? 17 : 30, lens = key.shadow.camera;
      if (key.castShadow && lens.right !== span) {
        lens.right = lens.top = span;
        lens.left = lens.bottom = -span;
        lens.updateProjectionMatrix();
        beat = false;
      }
      // The craft drift slowly: every second frame is enough for their shadows where the graphics chip is shared.
      if (key.castShadow && tier.name === "mid") {
        renderer.shadowMap.autoUpdate = false;
        if ((beat = !beat)) renderer.shadowMap.needsUpdate = true;
      }
      // Real shadows make the short screen-space ones redundant up close, where they band.
      grade.sun = key.castShadow ? null : sun.value;
      grade.render(scene,cam,t);
    },
    dispose() { grade.dispose(); disposeAll(renderer,scene); },
  };
};

/** The Endurance, with the Ranger still docked, goes through the wormhole. */
export const createWormhole: ActFactory = (canvas, tier) => {
  const renderer = makeRenderer(canvas,tier), grade = new Grade(renderer,tier);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42,1,.5,2400);
  const gate = new THREE.Vector2(), progress = { value: 0 }, panorama = { value: null as THREE.Texture | null };
  let ship: ReturnType<typeof passage> | undefined, atlas: THREE.WebGLRenderTarget | undefined, x = 0, take = -1;
  const distant = { value: 0 }, roll = { value: 0 }, arrive = { value: 0 }, lamp = tier.name === "low" ? undefined : new THREE.PointLight(0xffffff,0,20,1.7);
  const there = new THREE.Vector3(50,92,44), below = new THREE.Vector3(-.5,-.8,.1), wheel = new THREE.Vector3(0,1.1,.2);
  const mouth = backdrop({ gate: { value: gate }, progress, distant, roll, arrive, panorama, touch: { value: new THREE.Vector4(0,0,1,0) } }, 3, throat);
  scene.add(mouth);
  const key = new THREE.DirectionalLight(0xfff4de,3.6), bounce = new THREE.DirectionalLight(0x86b4ff,1.12), sun = new THREE.Vector3();
  return {
    async load(report) {
      grade.preparePost(cam);
      const arriving = Promise.all([loadEndurance(tier),loadRanger(tier)]);
      atlas = await makePanorama(renderer,tier.name === "high" ? 1536 : tier.name === "mid" ? 1024 : 768);
      panorama.value = atlas.texture;
      const [station,{ model: ranger }] = await arriving;
      if (lamp) scene.add(lamp);
      ship = passage(scene,station,ranger,lamp);
      ship.warm();
      mouth.material.uniforms.touch = ship.touch;
      // The sun behind our left shoulder, the far galaxy's warm core ahead, blue from the mouth.
      key.position.set(-70,55,60);
      bounce.position.set(.3,-.5,-1);
      key.target = scene;
      await surround(renderer,scene,[[0xfff1da,24,new THREE.Vector3(-28,22,24),3],[0xffcf94,1.5,new THREE.Vector3(4,-2,-40),9],[0x3d66a8,.5,new THREE.Vector3(10,-4,-60),30]]);
      scene.environmentIntensity = .7;
      scene.add(key,bounce,new THREE.AmbientLight(0x7f9ac8,.12));
      grade.movers = [{ body: ship.body, r: 34 }];
      grade.sun = sun.copy(key.position).normalize();
      grade.reach = 2.2;
      grade.u.uBloom!.value = .4;
      grade.u.uAberration!.value = .012;
      grade.u.uGrain!.value = .009;
      grade.u.uVignette!.value = .32;
      await grade.warm(scene,cam);
      report(1);
    },
    setProgress(v) { x = v; },
    resize(w,h) {
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      cam.aspect = w/h;
      cam.updateProjectionMatrix();
      const half = Math.tan(THREE.MathUtils.degToRad(cam.fov/2));
      gate.set(half*cam.aspect,half);
    },
    frame(_dt,t) {
      const p = clamp((x-DISTANT)/(ARRIVED-DISTANT)), k = clamp((x-ARRIVED)/(1-ARRIVED)), off = x < DISTANT ? clamp(x/DISTANT) : 1, next = off < 1 ? 2 : p < HULL ? 0 : 1;
      if (next !== take) { take = next; grade.cut(); }
      progress.value = p;
      distant.value = off < 1 ? Math.max(.002,1-off) : 0;
      if (off < 1) ship?.adrift(off,t,gate); else ship?.update(p,t,gate);
      if (k > 0) ship?.depart(k,t,gate);
      roll.value = off === 1 && p < HULL ? spin() : 0;
      arrive.value = ramp(k,0,.45);
      grade.u.uFade!.value = 0;
      key.intensity = off < 1 ? 4.6 : p < HULL ? 1.7 : 3.6;
      bounce.intensity = p < HULL ? .3 : lerp(1.12,.7,ramp(k,0,.4));
      // over the Ranger's back the sun stands behind the other shoulder, or its upper side would lie in shade
      const hull = off === 1 && p < HULL, upright = clamp((1.3-cam.aspect)/.8);
      // (a wide screen sees the panel overhead as well, so there the light comes in low, across it)
      key.position.set(hull ? 64 : -70,hull ? lerp(-20,30,upright) : 55,hull ? lerp(30,60,upright) : 60);
      // in the new system the light comes from above, off the same bright disk that lights the planet
      key.position.lerp(there,arrive.value);
      bounce.position.set(.3,-.5,-1).lerp(below,arrive.value);
      bounce.color.setHex(hull && upright < 1 ? 0xc3ccd8 : 0x86b4ff);
      if (hull) {
        // light off the wheel's other modules, so that the panel below is not lost in the dark
        bounce.position.lerp(wheel,1-upright);
        bounce.intensity = lerp(1.15,.3,upright);
        key.intensity = lerp(1.5,1.7,upright);
      }
      sun.copy(key.position).normalize();
      grade.u.uStreak!.value = .077*ramp(p,.68,.76)*(1-ramp(p,.77,.87));
      grade.u.uExposure!.value = 1+.19*ramp(p,.7,.8)*(1-ramp(p,.8,.95));
      grade.render(scene,cam,t);
    },
    dispose() {
      panorama.value = null;
      atlas?.dispose();
      grade.dispose();
      disposeAll(renderer,scene);
    },
  };
};
