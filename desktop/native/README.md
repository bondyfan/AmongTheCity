# Among The City for Windows x64

This test build covers driving near Pardubice railway station. It is a separate
native target. It has no dependency on the web launcher, a browser, a running
server, or an account. There is no save import, traffic, multiplayer or mission
logic yet. CTI-ME.txt contains the controls and test procedure.

## Windows build

Use a Windows x64 MSVC toolchain with stable Rust, Python 3.11+ and Node 22+.
From this directory, the following commands reproduce the development package
when a Windows build has been requested.

```powershell
npm ci --ignore-scripts
node --max-old-space-size=3072 export.mjs
cargo +stable build --release --locked
cargo +stable test --release --locked -- --test-threads=1
```

The exporter runs the game's CZ map decoder, chunk mesher, façade painter
and vehicle factory offline. The resulting mesh, two textures, road heights,
wheel pivots and building edges are embedded in the EXE. The native renderer
uses vertex colours and standard PBR materials. Shader-specific details such
as animated signs and procedural surfaces are simplified. Re-export when the
map or the assets change. On Frank's Mac, check atc-heavy capacity and gate
the export, tests and captures as required by the project instructions.

The Windows workflow bundles the signed NVIDIA runtime libraries downloaded
by bevy_framegen, along with the applicable notices. The application executable
itself is unsigned. The workflow launches the packaged game with --smoke and
checks the D3D12 device LUID before driving and taking a screenshot. That flag
allows a software adapter on the CI machine and leaves NGX disabled. Normal
launches exclude software adapters. --require-rtx additionally refuses any
adapter that is not identified as NVIDIA RTX.

## Hardware verification

Use a hybrid laptop and current NVIDIA drivers. Check the GPU name and LUID
in %LOCALAPPDATA%\\AmongTheCity\\native.log, run B twice at each setting, and
compare the second pass at fixed resolution and VSync. First check native
resolution, then Quality, then optional frame generation. The game loop FPS,
p99 frame time and additional generated frames are separate metrics. Inspect
fast turns, signs, vehicle edges, window resizing and HUD stability.

Upscaling and motion vectors use bevy_framegen with the NVIDIA NGX backend.
NVAPI low latency sleep runs once before input processing, without boost
or latency markers. This prototype does not claim a validated Reflex
integration. Frame generation is experimental and needs hardware validation.
Keep the existing web download in service until those checks pass. Review
NVIDIA SDK branding and pre-commercial release notification requirements
in the packaged NVIDIA license before commercial distribution.
