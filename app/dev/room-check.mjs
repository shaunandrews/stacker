// Run in a disposable emulator session: enters via the real splash twice, then builds House.
export default async function run({frame, page}) {
  return (frame ?? page).evaluate(async () => {
    const s = window.stacker, xr = s.renderer.xr;
    const pause = ms => new Promise(r => setTimeout(r, ms));
    async function until(f) { for (let n=0;n<100;n++) { if(f()) return; await pause(50); } throw Error('Session transition timed out'); }
    for(let i=0;i<2;i++) {
      if (xr.getSession()) { await xr.getSession().end(); await until(()=>!xr.isPresenting); }
      document.querySelector('#enter-xr').click(); await until(()=>xr.isPresenting); await pause(150);
    }
    await s.startKit('7796-1','House'); let guard=120; while(s.kit && guard-->0) s.skipStep();
    await pause(1500);
    return {features:Array.from(xr.getSession().enabledFeatures),pieces:s.placedRecs.length,fps:s.stats.fps,worstMs:s.stats.worstMs,planes:s.surfaces.children.length,depth:xr.hasDepthSensing(),roomReflections:!!s.roomLight.env,roomLight:s.roomLight.intensity>0,draws:s.renderer.info.render.calls,triangles:s.renderer.info.render.triangles};
  });
}
