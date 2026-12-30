import * as THREE from "three";
import { docking } from "./docking";
import { HULL, loadEndurance, passage } from "./endurance";
import { loadRanger } from "./ranger";
import { AHEAD, CUT, FREE, separation } from "./separation";
import type { ActFactory } from "@/stage/types";
import { Grade, NOISE, STARS, disposeAll, eachMesh, lightFrom, loadLocal, bake, makeRenderer, ramp } from "./kit";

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

// Earth fixed beneath the craft, so it moves past properly as the camera turns.
// The ocean highlights, grazing atmospheric path and cloud sheet all use the same surface normal.
const horizon = /* glsl */ `
  uniform mat3 look;
  uniform vec3 sun;
  vec3 night(vec3 d) { return vec3(.0012,.0019,.0035) + vec3(.79,.9,1.)*(.55*star(d,58.) + .30*star(d.zxy,121.)); }
  vec3 landscape(vec2 uv) {
    vec3 dir = look*normalize(vec3(uv,-1.));
    vec3 center = vec3(0.,-1.085,0.);
    float along = dot(center,dir);
    float hit = 1. - dot(center,center) + along*along;
    if (along < 0.) return night(dir);
    float below = smoothstep(0.,.30,along); // the glow thins out before the line of sight leaves the air
    vec3 n = dir*(along-sqrt(max(0.,hit))) - center;
    float day = smoothstep(-.12,.78,dot(n,sun));
    vec3 blue = vec3(.062,.34,.89);
    float haze = exp(-abs(hit)*72.);
    vec3 air = blue*(haze*1.5 + .12*exp(-abs(hit)*15.));
    if (hit < -.004) return night(dir) + air*(.1+day)*below;
    vec2 st = n.xz * 9. + vec2(3.,progress*2.2);
    float weather = fbm(st);
    vec2 warp = st + vec2(weather,fbm(st+13.))*.64;
    float cloud = fbm(warp*4.4) + .29*fbm(warp*36.) + weather*.28;
    float cover = smoothstep(.65,.95,cloud);
    float spec = pow(max(0.,dot(reflect(dir,n),sun)),42.);
    vec3 sea = vec3(.009,.068,.155) + vec3(.58,.7,.83)*spec;
    vec3 surface = mix(sea,vec3(.73,.8,.86)*cloud,cover);
    surface = mix(surface,blue*.82,exp(-max(hit,0.)*5.));
    surface *= .019+1.42*day;
    return mix(night(dir),surface,smoothstep(-.003,.003,hit)) + air*(.1+day);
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
  uniform sampler2D panorama;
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
    vec2 xy=uv-vec2(.19*gate.x,-.04)*(1.-align);
    vec2 ripple=uv-touch.xy;
    float rings=length(ripple)/touch.z, swell=touch.w*exp(-.30*rings*rings)*sin(rings*5.2+touch.w*9.);
    float angularRadius=atan(min(gate.x,gate.y)*.43);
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
    nearRay.xy=turn(.37+progress*.16)*nearRay.xy;
    nearRay.yz=turn(-.175)*nearRay.yz;
    nearRay.xz=turn(-1.34)*nearRay.xz;
    float inside=mix(1.02*asin(min(b,1.))+.92*b*winding,theta,exitPhase);
    vec3 farRay=vec3(radial*sin(inside),cos(inside));
    farRay.xy=turn(-.63+.93*progress*progress)*farRay.xy;
    farRay.yz=turn(.16-.25*align)*farRay.yz;
    farRay.xz=turn(.43-.51*align+.19*exitPhase)*farRay.xz;
    vec3 nearSky=universe(nearRay)*.31;
    vec3 farSky=universe(farRay)*(1.43-.55*exitPhase);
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
    reflected.xy=turn(.37+progress*.16)*reflected.xy;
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
      col+=mix(vec3(.55,.70,1.),vec3(1.,.74,.48),h21(vec2(row,5.)))*thread*band*exitPhase*(.10+.75*pow(seed,9.));
      col+=vec3(.34,.40,.52)*exitPhase*.10*exp(-pow((reach/gate.y-1.80)/.035,2.))*smoothstep(1.,.2,abs(at));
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
  scene.add(backdrop({ gate: { value: gate }, progress, look, sun: { value: SUN } }, tier.name === "high" ? 6 : tier.name === "mid" ? 4 : 3, horizon));
  const key = new THREE.DirectionalLight(0xfff4de,5.1), bounce = new THREE.DirectionalLight(0x9cc4ff,1.7), middle = new THREE.Object3D();
  const sunOffset = SUN.clone().setLength(90), up = new THREE.Vector3(0,-1,0);
  key.target = bounce.target = middle;
  let dock: ReturnType<typeof docking> | undefined, first: ReturnType<typeof separation> | undefined;
  let p = 0, pixels = 720, beat = false, take = -1;
  const movers: { body: THREE.Object3D; r: number }[][] = [[],[],[]];
  return {
    async load(report) {
      const assets = Promise.all([loadLocal("idss"), loadRanger(tier), loadEndurance(tier)] as const);
      grade.prepare(scene,cam);
      const [port,{ model: ranger },station] = await assets;
      first = separation(scene,{ ranger: ranger.clone(), endurance: station.clone() },tier);
      dock = docking(scene,{ lander: ranger, station, port: port?.model ?? null },tier);
      eachMesh(first.ship,(mesh,mat) => { if (!mat.transparent) mesh.castShadow = mesh.receiveShadow = true; });
      movers[0] = [{ body: first.ship, r: 7 },{ body: first.stage, r: 17 }];
      movers[1] = [{ body: first.ship, r: 8 }];
      movers[2] = [{ body: dock.lander, r: 7 },{ body: dock.rig, r: 32 }];
      // a hard sun, and the sunlit Earth filling everything below
      await surround(renderer,scene,[[0xfff1da,26,SUN.clone().multiplyScalar(40),3.2],[0x4f8fd8,.62,new THREE.Vector3(0,-62,0),47]]);
      scene.environmentIntensity = .75;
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
      await grade.warm(scene,cam);
      report(1);
    },
    setProgress(x) { p = x; },
    resize(w,h) {
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      pixels = h*tier.dpr;
      cam.aspect = w/h;
      cam.updateProjectionMatrix();
      const half = Math.tan(THREE.MathUtils.degToRad(cam.fov/2));
      gate.set(half*cam.aspect,half);
    },
    frame(_dt,t) {
      if (!first || !dock) return;
      const next = p < AHEAD ? 0 : p < CUT ? 1 : 2;
      if (next !== take) { take = next; beat = false; grade.cut(); grade.movers = movers[next]!; }
      progress.value = p;
      const centre = first.update(p,t,cam,pixels);
      const range = dock.update(p,cam,t,pixels);
      look.value.setFromMatrix4(cam.matrixWorld);
      if (centre) middle.position.copy(centre); else middle.position.set(0,0,1);
      key.position.copy(middle.position).add(sunOffset);
      bounce.position.copy(middle.position).add(up);
      middle.updateMatrixWorld();
      grade.u.uFade!.value = Math.max(1-ramp(Math.abs(p-CUT),0,.022),1-ramp(Math.abs(p-AHEAD),0,.016));
      // the lens settles on the seal as the craft meet
      grade.u.uFocus!.value = range || 100;
      grade.u.uAperture!.value = range ? .09*ramp(p,.76,.86)*(1-ramp(p,.95,.99)) : 0;
      // The map covers only what is close, for finer edges.
      const span = take === 0 ? (p < .17 ? 26 : 17) : take === 1 ? 10 : 17, lens = key.shadow.camera;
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
      grade.sun = key.castShadow ? null : SUN;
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
  let ship: ReturnType<typeof passage> | undefined, atlas: THREE.WebGLRenderTarget | undefined, p = 0, take = -1;
  const mouth = backdrop({ gate: { value: gate }, progress, panorama, touch: { value: new THREE.Vector4(0,0,1,0) } }, 3, throat);
  scene.add(mouth);
  const key = new THREE.DirectionalLight(0xfff4de,3.6), bounce = new THREE.DirectionalLight(0x86b4ff,1.12), sun = new THREE.Vector3();
  return {
    async load(report) {
      grade.preparePost(cam);
      const arriving = Promise.all([loadEndurance(tier),loadRanger(tier)]);
      atlas = await makePanorama(renderer,tier.name === "high" ? 1536 : tier.name === "mid" ? 1024 : 768);
      panorama.value = atlas.texture;
      const [station,{ model: ranger }] = await arriving;
      ship = passage(scene,station,ranger);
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
    setProgress(x) { p = x; },
    resize(w,h) {
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      cam.aspect = w/h;
      cam.updateProjectionMatrix();
      const half = Math.tan(THREE.MathUtils.degToRad(cam.fov/2));
      gate.set(half*cam.aspect,half);
    },
    frame(_dt,t) {
      const next = p < HULL ? 0 : 1;
      if (next !== take) { take = next; grade.cut(); }
      progress.value = p;
      ship?.update(p,t,gate);
      grade.u.uFade!.value = 1-ramp(Math.abs(p-HULL),0,.02);
      key.intensity = p < HULL ? 1.7 : 3.6;
      bounce.intensity = p < HULL ? .3 : 1.12;
      // over the Ranger's back the sun stands behind the other shoulder, or its upper side would lie in shade
      key.position.set(p < HULL ? 64 : -70,p < HULL ? 30 : 55,60);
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
