import * as THREE from "three";
import { docking, saturn } from "./docking";
import { weather } from "./effects";
import type { ActFactory } from "@/stage/types";
import { Grade, NOISE, disposeAll, eachMesh, lerp, loadTexture, loadLocal, bake, makeRenderer, ramp } from "./kit";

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
  vec3 night(vec2 q) {
    float light = .36*stars(q*44.) + .14*stars(q*115.);
    return vec3(.0012,.0019,.0035) + vec3(.79,.9,1.) * light;
  }
`;

// Ray/sphere intersection for the horizon. The ocean highlights, grazing
// atmospheric path and cloud sheet all use the same surface normal.
const horizon = /* glsl */ `
  vec3 landscape(vec2 uv) {
    vec2 q = turn(.21-.33*progress) * uv;
    vec3 dir = normalize(vec3(q,-1.));
    vec3 center = vec3(.11,-1.01-.25*progress,-.74);
    float along = dot(center,dir);
    float hit = 1. - dot(center,center) + along*along;
    vec3 n = dir*(along-sqrt(max(0.,hit))) - center;
    vec3 sun = normalize(vec3(-.77,.56,.18));
    float day = smoothstep(-.12,.78,dot(n,sun));
    vec3 blue = vec3(.062,.34,.89);
    vec3 space = night(q + vec2(.06*progress,0.));
    float haze = exp(-abs(hit)*72.);
    vec3 air = blue*(haze*1.8 + .14*exp(-abs(hit)*13.));
    if (hit < -.004) return space + air*(.1+day);
    vec2 st = n.xz * 7. + vec2(progress*.8,3.);
    float weather = fbm(st);
    vec2 warp = st + vec2(weather,fbm(st+13.))*.64;
    float cloud = fbm(warp*4.4) + .29*fbm(warp*36.) + weather*.28;
    float cover = smoothstep(.65,.95,cloud);
    float spec = pow(max(0.,dot(reflect(dir,n),sun)),42.);
    vec3 sea = vec3(.009,.068,.155) + vec3(.58,.7,.83)*spec;
    vec3 surface = mix(sea,vec3(.73,.8,.86)*cloud,cover);
    surface = mix(surface,blue*.82,exp(-max(hit,0.)*5.));
    surface *= .019+1.42*day;
    return mix(space,surface,smoothstep(-.003,.003,hit)) + air*(.1+day);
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
    float r=length(xy);
    vec2 radial=xy/max(r,.000001);
    float theta=atan(r);
    float angularRadius=atan(min(gate.x,gate.y)*.43);
    float distanceToCenter=mix(1./sin(angularRadius),1.,smoothstep(-.06,.84,progress*progress*1.12));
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
    vec3 shine=universe(reflected)*vec3(.75,.9,1.2);
    farSky=mix(farSky,shine,fresnel);
    float bevel=pow(min(b,1.),4.)*(1.-exitPhase);
    farSky+=vec3(.012,.036,.075)*bevel*(.72+.48*radial.y);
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
    col+=vec3(1.,.84,.61)*arc*pow(abs(rotated.x),13.)*(1.-lens);
    return col;
  }
`;

function spaceAct(crossing: boolean): ActFactory {
  return (canvas, tier) => {
    const renderer = makeRenderer(canvas, tier);
    const grade = new Grade(renderer, tier);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(42, 1, .5, 600);
    const gate = new THREE.Vector2();
    const globe = { value: null as THREE.Texture | null }, bands = { value: null as THREE.Texture | null };
    const approach = { value: 0 };
    let dock: ReturnType<typeof docking> | undefined;
    const progress = { value: 0 };
    const panorama = { value: null as THREE.Texture | null };
    let atlas: THREE.WebGLRenderTarget | undefined;
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { gate: { value: gate }, progress, panorama, globe, bands, approach },
      depthWrite: false,
      vertexShader: `
        varying vec2 film;
        void main(){ film=position.xy; gl_Position=vec4(film,1.,1.); }
      `,
      fragmentShader: `#define OCT ${tier.name === "high" ? 6 : tier.name === "mid" ? 4 : 3}
        ${NOISE}
        ${sky}
        ${crossing ? throat : horizon + saturn}
        void main() {
          gl_FragColor=vec4(${crossing ? "" : "approach > 0. ? saturnView(film*gate) : "}landscape(film*gate),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    backdrop.frustumCulled = false;
    backdrop.renderOrder = 10;
    scene.add(backdrop);
    const carrier = new THREE.Group(), spin = new THREE.Group();
    carrier.add(spin);
    const key = new THREE.DirectionalLight(0xfff4de, 5.1);
    const sunOffset = new THREE.Vector3(-.77,.56,.18).setLength(90);
    key.target = carrier;
    const bounce = new THREE.DirectionalLight(0x96caff, 1.12);
    bounce.position.set(.2,-.85,.55);
    let p = 0;
    return {
      async load(report) {
        if (!crossing) {
          const assets = Promise.all([
            loadLocal("ring","station"), loadLocal("idss"), loadLocal("astronaut"),
            loadTexture("/models/local/saturn.jpg").catch(() => null),
            loadTexture("/models/local/bands.png").catch(() => null),
          ] as const);
          grade.prepare(scene, cam);
          const [asset, port, suit, planet, rings] = await assets;
          globe.value = planet;
          bands.value = rings;
          if (port) dock = docking(scene,port.model,suit?.model);
          else if (suit) {
            suit.model.visible = false;
            scene.add(suit.model);
          }
          if (!asset) throw new Error("Station model unavailable");
          const model = asset.model;
          const bounds = new THREE.Box3().setFromObject(model);
          const size = bounds.getSize(new THREE.Vector3());
          model.position.sub(bounds.getCenter(new THREE.Vector3()));
          spin.scale.setScalar(48 / Math.max(size.x, size.y, size.z));
          spin.add(model);
          scene.add(carrier, key, bounce, new THREE.AmbientLight(0xaabbdd, .21));
          if (tier.name === "high") {
            renderer.shadowMap.enabled = key.castShadow = true;
            renderer.shadowMap.type = THREE.PCFShadowMap;
            key.shadow.mapSize.set(1024,1024);
            Object.assign(key.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 48, far: 132 });
            key.shadow.camera.updateProjectionMatrix();
            key.shadow.normalBias = .045;
            key.shadow.bias = -.0002;
          }
          eachMesh(model, (mesh, mat) => {
            mesh.castShadow = mesh.receiveShadow = key.castShadow;
            if (mat.name === "lamp") mat.emissiveIntensity = 4;
            if (mat.map) mat.map.anisotropy = tier.name === "high" ? 8 : 2;
            // years outside: impact pits, panels bleached unevenly, edges rubbed to bare metal
            if (/^m\d/.test(mat.name)) weather(mat, "hull", {}, `
              float s = ${(Math.max(size.x, size.y, size.z) / 48).toFixed(5)}; vec3 at = vAt / s;
              float tone = grime(at * .55, face), pit = smoothstep(.80, .90, grime(at * 7., face) + .25 * vn(at.xy * 19. + at.z * 11.)), line = grime(at * vec3(6., .7, 6.), face);
              diffuseColor.rgb *= .80 + .42 * tone; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.295,.29), .45 * smoothstep(.60, .74, line)); diffuseColor.rgb *= 1. - .6 * pit;
              roughnessFactor = clamp(roughnessFactor + (tone - .5) * .5 - .2 * smoothstep(.60, .74, line), .2, 1.); normal = rough3(normal, s * -.03 * pit);`);
          });
          report(.85);
        } else {
          grade.preparePost(cam);
          atlas = await makePanorama(renderer,tier.name === "high" ? 1536 : tier.name === "mid" ? 1024 : 768);
          panorama.value = atlas.texture;
        }
        grade.u.uBloom!.value = crossing ? .4 : .2;
        if (!crossing) {
          grade.movers = [{ body: spin, r: 34 }];
          grade.sun = sunOffset.clone().normalize();
          grade.reach = 2.2;
        } else grade.u.uAberration!.value = .012;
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
        progress.value = p;
        if (!crossing) {
          const cut = !!dock && p >= .6;
          const arc = ramp(p,.09,dock ? .58 : 1);
          carrier.visible = !cut;
          approach.value = cut && globe.value && bands.value ? .01+.99*ramp(p,.6,.99) : 0;
          grade.u.uFade!.value = dock ? 1-ramp(Math.abs(p-.6),0,.043) : 0;
          dock?.(p,cam.aspect,t);
          const distance = lerp(223,74,arc) / Math.min(1,cam.aspect);
          carrier.position.set((.3-.44*arc)*gate.x*distance, (.11-.13*arc)*gate.y*distance, -distance);
          if (cut) carrier.position.set(0,0,-5);
          key.position.copy(carrier.position).add(sunOffset);
          carrier.rotation.set(.4-.61*arc, -1.08+1.35*arc,.36-.23*arc,"YXZ");
          spin.rotation.z = -.11*t - 1.9*p;
        }
        if (crossing) {
          grade.u.uStreak!.value = .077*ramp(p,.68,.78)*(1-ramp(p,.78,.94));
          grade.u.uExposure!.value = 1+.19*ramp(p,.7,.8)*(1-ramp(p,.8,.95));
        }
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
}

export const createOrbit = spaceAct(false);
export const createWormhole = spaceAct(true);
