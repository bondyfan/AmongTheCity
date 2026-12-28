// A host without a browser supplies the display before main.js is imported.
// The world and its render passes always belong to the game.
export let nativeDisplay = null;

export function bindNativeDisplay(canvas) {
  if (nativeDisplay) throw new Error('Display already bound');
  nativeDisplay = {
    domElement: canvas,
    capabilities: {getMaxAnisotropy: () => 4},
    info: {render: {frame: 0}},
    shadowMap: {},
    getRenderTarget: () => null,
    setDrawingBufferSize(width, height, ratio) {
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
    },
  };
}
