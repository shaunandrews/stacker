import { DoubleSide, Group, Mesh, ShadowMaterial, Shape, ShapeGeometry, Vector3 } from '@iwsdk/core';

// XR plane polygons lie in local XZ. Only draw shadows, never a virtual tabletop.
export class RoomSurfaces extends Group {
  private planes = new Map<XRPlane, { mesh: Mesh; changed: number }>();
  private shadow = new ShadowMaterial({ opacity: 0.32, side: DoubleSide, depthWrite: false });
  private point = new Vector3();

  sync(frame: XRFrame | null, space: XRReferenceSpace | null) {
    const planes = frame?.detectedPlanes;
    for (const [p, item] of this.planes) if (!planes?.has(p)) {
      this.remove(item.mesh); item.mesh.geometry.dispose(); this.planes.delete(p);
    }
    if (!frame || !space || !planes) return;
    for (const p of planes) {
      if (p.orientation !== 'horizontal' || p.polygon.length < 3) continue;
      let item = this.planes.get(p);
      if (!item || item.changed !== p.lastChangedTime) {
        const shape = new Shape();
        p.polygon.forEach((v, i) => i ? shape.lineTo(v.x, -v.z) : shape.moveTo(v.x, -v.z));
        const geom = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
        if (item) { item.mesh.geometry.dispose(); item.mesh.geometry = geom; item.changed = p.lastChangedTime; }
        else {
          const mesh = new Mesh(geom, this.shadow); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
          item = { mesh, changed: p.lastChangedTime }; this.planes.set(p, item); this.add(mesh);
        }
      }
      const pose = frame.getPose(p.planeSpace, space);
      item.mesh.visible = !!pose;
      if (pose) { item.mesh.matrix.fromArray(pose.transform.matrix); item.mesh.matrixWorldNeedsUpdate = true; }
    }
  }

  // Snap only on release, within 3 cm and inside the measured polygon. No chasing a drifting plane.
  landing(center: Vector3, thickness: number): number | undefined {
    let best: number | undefined;
    for (const [p, { mesh }] of this.planes) {
      if (!mesh.visible) continue;
      const q = mesh.worldToLocal(this.point.copy(center));
      let inside = false;
      const poly = p.polygon;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.z > q.z) !== (b.z > q.z) && q.x < (b.x-a.x)*(q.z-a.z)/(b.z-a.z)+a.x) inside = !inside;
      }
      if (!inside) continue;
      q.y = 0;
      const dy = mesh.localToWorld(q).y + thickness - center.y;
      if (Math.abs(dy) < 0.03 && (best === undefined || Math.abs(dy) < Math.abs(best))) best = dy;
    }
    return best;
  }
}
