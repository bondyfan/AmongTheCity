# Three.js in Among The City

The game defaults to r160. Players can opt into r188 in graphics settings.
The existing import map, Vite alias and Node resolver all point to
`three.module.js`. This small module exposes the named exports shared by both
releases and the optional r188 `Timer`. Keep it as the single entry point
for game code. The loader and geometry utilities select the same release.

- `r160/` contains the original Three.js module and its two add-ons from this project.
- `r188/` contains [three@0.188.0](https://www.npmjs.com/package/three/v/0.188.0)
  with its [MIT license](./r188/three.LICENSE), both build modules, GLTFLoader,
  BufferGeometryUtils and SkeletonUtils.

The add-ons import their sibling modules via relative paths so that a worker,
loader and scene all use the same constructors. The version is fixed when the
document starts. A mesh worker receives it in its name alongside the region.

When updating either release, check the exported names, the clock in
`js/main.js`, scene traversal in `js/scenegraph.js` and the texture copy in
`js/wordmarkatlas.js`. Run the [switch check](../tests/three-webgpu-benchmark.mjs)
with `--switch` through `atc-heavy`. It uses one offline WebGPU page.
