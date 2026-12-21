# Třída Míru, Ultra paving

The three 2048 × 2048 WebP atlases are derived from Charlotte Baglioni's
[Cobblestone Pavement](https://polyhaven.com/a/cobblestone_pavement)
on Poly Haven, [CC0](https://polyhaven.com/license). Source maps are the 4K
diffuse and 2K OpenGL normal, AO, roughness and displacement JPGs. All are
served locally. The previous 1K maps in assets/miru are unchanged.

Each atlas has the same 128 stones in eight columns and sixteen rows. Joint
positions were estimated from the scan, then individual stones were cropped
and resampled to 256 × 128 texels. The source pavement spans 2.5 m. The
game re-lays its stones as longer rectangular blocks to suit the avenue.

* granite.webp contains sRGB albedo.
* relief.webp contains linear tangent normal XY with 1.58× gain about 128.
* finish.webp contains linear AO, expanded roughness and relative height.
  Before encoding, green is 96 + 10 × (roughness byte minus 240), blue is
  151 + 2.6 × (height byte minus 161), both clamped to byte range.

Placement, colour grading, wear, gutters, grates and surface response are
artistic approximations. No site scan of Pardubice or concept artwork is used.
