/** Builds one mesh from many plain shapes, coloured per vertex. Metres, Y up. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// One draw per moving assembly. Shapes use metres and elevations above the nozzle exit.
export function assembly() {
  const parts: THREE.BufferGeometry[] = [];
  function part(g: THREE.BufferGeometry, tint: number, ...[x,y,z]: [number,number,number]) {
    const c = new THREE.Color(tint);
    const colors = new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3), 3);
    for (let i = 0; i < colors.count; ++i) colors.setXYZ(i, c.r, c.g, c.b);
    parts.push(g.translate(x,y,z).setAttribute("color", colors));
  }
  function box(...[x,y,z,w,h,d,color,angle=0]: [number,number,number,number,number,number,number,number?]) {
    part(new THREE.BoxGeometry(w,h,d).rotateZ(angle), color, x,y,z);
  }
  function tube(...[x,y,z,r,h,color,top=r]: [number,number,number,number,number,number,number?]) {
    part(new THREE.CylinderGeometry(top,r,h,r>1.2?40:12),color,x,y+h*.5,z);
  }
  function build() {
    const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .54, metalness: .14,
    }));
    parts.forEach(g => g.dispose());
    parts.length = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  return { part, box, tube, build };
}
