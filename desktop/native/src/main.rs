#![cfg_attr(not(test), windows_subsystem = "windows")]

mod benchmark;
mod drive;
mod gpu;
mod hud;
mod latency;
mod scene;

use bevy::{
    core_pipeline::tonemapping::Tonemapping,
    prelude::*,
    render::{
        RenderPlugin,
        view::screenshot::{Screenshot, save_to_disk},
    },
    window::PresentMode,
};
use bevy_framegen::prelude::*;
use std::{io::Write, path::PathBuf, sync::OnceLock};

#[derive(Resource)]
struct Options {
    gpu: String,
    smoke: bool,
    native: bool,
}
static LOG: OnceLock<PathBuf> = OnceLock::new();
fn log_line(line: String) {
    if let Some(path) = LOG.get()
        && let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
    {
        let _ = writeln!(f, "{line}");
    }
}
fn flag(arg: &str) -> bool {
    std::env::args_os().any(|a| a == arg)
}
fn report(message: &str) {
    log_line(message.to_owned());
    if !flag("--smoke") {
        use windows::{
            Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW},
            core::{HSTRING, w},
        };
        // SAFETY: strings live through the synchronous dialog.
        unsafe {
            MessageBoxW(
                None,
                &HSTRING::from(message),
                w!("Among The City"),
                MB_ICONERROR | MB_OK,
            );
        }
    }
}
fn main() {
    let folder = if flag("--smoke") {
        PathBuf::from(".")
    } else {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("AmongTheCity")
    };
    let _ = std::fs::create_dir_all(&folder);
    let path = folder.join("native.log");
    let _ = std::fs::write(&path, "Among The City / Pardubice / 0.1.0\n");
    let _ = LOG.set(path);
    std::panic::set_hook(Box::new(|err| report(&err.to_string())));
    if let Err(message) = launch() {
        report(&message);
        std::process::exit(1);
    }
}
fn launch() -> Result<(), String> {
    let smoke = flag("--smoke");
    let (render_creation, gpu, latency) =
        bevy::tasks::block_on(gpu::init(smoke, flag("--require-rtx")))?;
    let district = scene::District::read().map_err(|e| e.to_string())?;
    let native = flag("--native-resolution");
    let settings = if !smoke && gpu.to_ascii_uppercase().contains("RTX") {
        FrameGenSettings::with_dlss("10ed5bcd-8d97-45d8-a7be-e27855f860db")
    } else {
        default()
    };
    let mut app = App::new();
    if let Some(mut api) = latency {
        api.configure(true);
        app.insert_resource(api);
    }
    app.add_plugins(FrameGenPlugin::new(settings))
        .add_plugins(
            DefaultPlugins
                .set(WindowPlugin {
                    primary_window: Some(Window {
                        title: format!(
                            "Among The City   /   Pardubice   /   WebGPU DX12   /   {gpu}"
                        ),
                        resolution: if smoke {
                            (960, 540).into()
                        } else {
                            (1280, 720).into()
                        },
                        present_mode: PresentMode::AutoNoVsync,
                        ..default()
                    }),
                    ..default()
                })
                .set(RenderPlugin {
                    render_creation,
                    synchronous_pipeline_compilation: smoke,
                    ..default()
                }),
        )
        .insert_resource(Options { gpu, smoke, native })
        .insert_resource(scene::Scene(Some(district)))
        .insert_resource(drive::Driver::default())
        .init_resource::<benchmark::Run>()
        .insert_resource(ClearColor(Color::srgb(0.59, 0.78, 0.94)))
        .insert_resource(GlobalAmbientLight {
            color: Color::srgb(0.84, 0.91, 1.),
            brightness: 480.,
            ..default()
        })
        .add_systems(Startup, (scene::spawn, lighting, hud::setup))
        .add_systems(First, latency::before_input)
        .add_systems(
            Update,
            (hud::controls, benchmark::sample, drive::update, hud::update).chain(),
        );
    if smoke {
        app.add_systems(Last, smoke_capture);
    }
    if app.run().is_error() {
        return Err("Nativní renderer byl ukončen s chybou.".to_owned());
    }
    Ok(())
}
fn lighting(mut commands: Commands, opts: Res<Options>, support: Res<FrameGenSupport>) {
    log_line(format!("NGX capabilities {support:?}"));
    let mut camera = commands.spawn((
        Camera3d::default(),
        Msaa::Off,
        Tonemapping::TonyMcMapface,
        DistanceFog {
            color: Color::srgb(0.68, 0.8, 0.91),
            falloff: FogFalloff::Linear {
                start: 85.,
                end: 350.,
            },
            ..default()
        },
        Transform::from_xyz(-47., 223., -174.).looking_at(Vec3::new(-39., 221., -174.), Vec3::Y),
    ));
    if support.dlss && !opts.native {
        camera.insert(Upscaling {
            technique: Technique::Dlss,
            quality: UpscalingQuality::Quality,
            ..default()
        });
    }
    commands.spawn((
        DirectionalLight {
            illuminance: 13_000.,
            color: Color::srgb(1., 0.92, 0.81),
            shadow_maps_enabled: true,
            ..default()
        },
        Transform::from_xyz(-7., 9., 5.).looking_at(Vec3::ZERO, Vec3::Y),
    ));
}

fn smoke_capture(
    mut commands: Commands,
    mut frame: Local<u32>,
    mut exit: MessageWriter<AppExit>,
    car: Res<drive::Driver>,
) {
    *frame += 1;
    if *frame == 12 {
        commands
            .spawn(Screenshot::primary_window())
            .observe(save_to_disk("Pardubice.png"));
    }
    if *frame >= 16 && std::path::Path::new("Pardubice.png").exists() {
        log_line(format!(
            "Native smoke: {} updates, {:.2} m driven",
            *frame, car.distance
        ));
        exit.write(AppExit::Success);
    } else if *frame > 90 {
        panic!("No WebGPU screenshot");
    }
}
