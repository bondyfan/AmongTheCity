import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const { WorldRenderer }=await import('../js/webgpu/renderer.js');

function setup(t) {
  const previous=globalThis.GPUTextureUsage;
  globalThis.GPUTextureUsage={RENDER_ATTACHMENT:16,TEXTURE_BINDING:4};
  t.after(()=>{
    if (previous===undefined) delete globalThis.GPUTextureUsage;
    else globalThis.GPUTextureUsage=previous;
  });
  const allocations=[];
  const renderer={
    color:{}, canvas:{width:2560,height:1440},
    device:{createTexture({size:[width,height],usage}) {
      assert.equal(usage,20);
      const texture={width,height,destroyed:false,
        createView(){return {texture:this}},
        destroy(){assert.equal(this.destroyed,false);this.destroyed=true}};
      allocations.push(texture);
      return texture;
    }},
    textures:{white:{},group(base,wrap,texture) {
      assert.equal(base,this.white);
      assert.equal(wrap,false);
      return {texture};
    }},
  };
  const draw=(...afterRain)=>WorldRenderer.prototype.prepareGlass.call(renderer,{afterRain});
  return {renderer,allocations,draw};
}

const pane=(amount=1,low=false)=>({kind:16,material:{uniforms:{amount:{value:amount},low:{value:low}}}});

test('exterior, dry, low and single-sample views skip the extra glass resolve',t=>{
  const {renderer,allocations,draw}=setup(t);
  draw();
  draw({kind:2});
  draw(pane(0));
  draw(pane(1,true));
  renderer.color=null;
  draw(pane());
  assert.equal(allocations.length,0);
});

test('rain reuses one view, invalidates it on resize and releases it on exit or clearing',t=>{
  const {renderer,allocations,draw}=setup(t);
  draw({kind:2},pane(.35));
  const [first]=allocations;
  const view=renderer.glassView;
  assert.equal(view.texture,first);
  assert.equal(renderer.glassResolve.texture,first);
  draw(pane());
  assert.equal(renderer.glassView,view);
  assert.equal(allocations.length,1);
  renderer.canvas.height=1080;
  draw(pane());
  assert.equal(first.destroyed,true);
  assert.equal(renderer.glassView.texture,allocations[1]);
  assert.equal(renderer.glassResolve.texture.height,1080);
  draw();
  assert.equal(allocations[1].destroyed,true);
  assert.equal(renderer.glassView,null);
  assert.equal(renderer.glassResolve,null);
  draw(pane());
  draw(pane(0));
  assert.equal(allocations[2].destroyed,true);
  assert.equal(renderer.wetGlass,null);
});
