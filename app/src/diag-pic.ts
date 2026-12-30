// A small picture of what Stacker itself draws, for the /__diag flight recorder.
// First choice (`eye`): straight after the frame is drawn, copy the left eye of the real
// framebuffer down to a tiny target, so depth occlusion and everything else are included.
// Fallback (`scene`): re-render the scene from the left eye into the tiny target (no depth
// occlusion). Either way it holds only the app's own layer: the passthrough camera is
// composited by the headset after the app draws and never reaches WebGL.
// Where the app draws nothing the picture is black; `cov` says how much of it was drawn.
import { Color, SRGBColorSpace, UnsignedByteType, WebGLRenderTarget } from '@iwsdk/core';
import type { Camera, Scene, WebGLRenderer } from '@iwsdk/core';

export const PIC_W = 96;
export const PIC_H = 72;

let target: WebGLRenderTarget | null = null;
let full: WebGLRenderTarget | null = null;
const clear = new Color();

export interface Pic { jpeg: string; cov: number; w: number; h: number; src?: 'eye' | 'scene' }

function ensureTarget(_renderer: WebGLRenderer): WebGLRenderTarget {
  target ??= new WebGLRenderTarget(PIC_W, PIC_H, { type: UnsignedByteType, colorSpace: SRGBColorSpace });
  return target;
}

/**
 * Call from scene.onAfterRender while presenting: the eye framebuffer is still bound.
 * Returns null when it can't be read (a multiview texture array, or the browser refuses).
 */
export function snapEye(renderer: WebGLRenderer): Pic | null {
  const rt = renderer.getRenderTarget();
  if (!rt || (rt as unknown as { multiview?: boolean }).multiview || rt.depth > 1) return null;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const src = (renderer.properties.get(rt) as { __webglFramebuffer?: WebGLFramebuffer | null }).__webglFramebuffer ?? null;
  const t = ensureTarget(renderer);
  renderer.setRenderTarget(t); // makes sure our target exists on the GPU
  const dst = (renderer.properties.get(t) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer ?? null;
  const pixels = new Uint8Array(PIC_W * PIC_H * 4);
  let ok = false;
  try {
    while (gl.getError() !== gl.NO_ERROR) { /* drain old errors */ }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    // Side-by-side eyes: the left one is the left half.
    const w = rt.width, h = rt.height, eyeW = rt.width > rt.height * 1.5 ? Math.floor(w / 2) : w;
    gl.blitFramebuffer(0, 0, eyeW, h, 0, 0, PIC_W, PIC_H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    ok = gl.getError() === gl.NO_ERROR;
    if (!ok) {
      // A multisampled framebuffer can't be scaled in one go: resolve it at full size first.
      if (!full || full.width !== w || full.height !== h) { full?.dispose(); full = new WebGLRenderTarget(w, h, { type: UnsignedByteType }); }
      renderer.setRenderTarget(full);
      const mid = (renderer.properties.get(full) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer ?? null;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, mid);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, mid);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
      gl.blitFramebuffer(0, 0, eyeW, h, 0, 0, PIC_W, PIC_H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      ok = gl.getError() === gl.NO_ERROR;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, dst);
    if (ok) { gl.readPixels(0, 0, PIC_W, PIC_H, gl.RGBA, gl.UNSIGNED_BYTE, pixels); ok = gl.getError() === gl.NO_ERROR; }
  } finally {
    renderer.setRenderTarget(rt);
  }
  if (!ok) return null;
  const pic = encode(pixels);
  if (pic) pic.src = 'eye';
  return pic;
}

/** Renders, reads back and encodes the picture. Returns null when the renderer can't. */
export function snapApp(renderer: WebGLRenderer, scene: Scene, camera: Camera): Pic | null {
  ensureTarget(renderer);
  const xrOn = renderer.xr.enabled;
  const prevTarget = renderer.getRenderTarget();
  const prevAlpha = renderer.getClearAlpha();
  renderer.getClearColor(clear);
  const pixels = new Uint8Array(PIC_W * PIC_H * 4);
  try {
    renderer.xr.enabled = false; // draw with the eye camera into our target, not the headset's
    renderer.setRenderTarget(target!);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target!, 0, 0, PIC_W, PIC_H, pixels);
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(clear, prevAlpha);
    renderer.xr.enabled = xrOn;
  }
  const pic = encode(pixels);
  if (pic) pic.src = 'scene';
  return pic;
}

/** Flips the rows (WebGL reads bottom-up), counts drawn pixels, and makes a small JPEG on black. */
export function encode(pixels: Uint8Array, w = PIC_W, h = PIC_H): Pic | null {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  let drawn = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4, a = pixels[s + 3];
      if (a > 8) drawn++;
      // Onto black: what stays black is where the room shows through.
      img.data[d] = (pixels[s] * a) / 255; img.data[d + 1] = (pixels[s + 1] * a) / 255; img.data[d + 2] = (pixels[s + 2] * a) / 255; img.data[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const jpeg = canvas.toDataURL('image/jpeg', 0.6).replace(/^data:image\/jpeg;base64,/, '');
  return { jpeg, cov: +(drawn / (w * h)).toFixed(3), w, h };
}
