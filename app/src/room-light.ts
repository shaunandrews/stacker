import { Color, CubeTexture, Vector3, WebGLCubeRenderTarget } from '@iwsdk/core';
import type { WebGLRenderer } from '@iwsdk/core';

interface Estimate { primaryLightDirection: DOMPointReadOnly; primaryLightIntensity: DOMPointReadOnly }
type ProbeSession = XRSession & { preferredReflectionFormat?: string; requestLightProbe?: (opts: { reflectionFormat?: string }) => Promise<EventTarget> };

// No camera access or image capture. The browser may supply a light estimate,
// a reflection map, both, or neither. Keep the preset until real data arrives.
export class RoomLight {
  direction = new Vector3(); color = new Color(); intensity = 0;
  env: CubeTexture | null = null;
  private session: ProbeSession | null = null;
  private probe: EventTarget | null = null;
  private next = 0;
  async start(session: ProbeSession, renderer: WebGLRenderer) {
    this.stop(); this.session = session;
    if (!session.requestLightProbe) return;
    try {
      const probe = await session.requestLightProbe({reflectionFormat: session.preferredReflectionFormat});
      if (this.session !== session) return;
      this.probe = probe;
      const reflect = () => {
        if (this.probe !== probe) return;
        const binding = renderer.xr.getBinding() as unknown as { getReflectionCubeMap?: (probe: EventTarget) => WebGLTexture | null } | null;
        const tex = binding?.getReflectionCubeMap?.(probe);
        if (!tex) return;
        this.env ??= new WebGLCubeRenderTarget(16).texture as CubeTexture;
        Object.assign(renderer.properties.get(this.env) as object, { __webglTexture: tex });
        this.env.needsPMREMUpdate = true;
      };
      // The reflection map is adopted by poking Three's texture internals, which was never run on a
      // headset. Off until it is checked on a Quest; the light direction and colour still apply.
      void reflect;
    } catch { /* permission denied or feature not granted */ }
  }
  sample(frame: XRFrame | null, time: number) {
    if (!frame || !this.probe || time < this.next) return false;
    this.next = time + 0.25;
    const e = (frame as XRFrame & { getLightEstimate?: (p: EventTarget) => Estimate | null }).getLightEstimate?.(this.probe);
    if (!e) return false;
    const d = e.primaryLightDirection, c = e.primaryLightIntensity;
    this.direction.set(d.x,d.y,d.z).normalize();
    this.intensity = Math.max(c.x,c.y,c.z);
    if (this.intensity <= 0 || this.direction.lengthSq() < 0.5 || this.direction.y < 0.1) { this.intensity = 0; return false; }
    this.color.setRGB(c.x/this.intensity,c.y/this.intensity,c.z/this.intensity);
    return true;
  }
  stop() { this.session = this.probe = null; this.env?.dispose(); this.env = null; this.intensity = this.next = 0; }
}
