use crate::{Options, drive::Driver, latency::Latency, scene::Streets};
use bevy::{
    prelude::*,
    window::{MonitorSelection, PresentMode, WindowMode},
};
use bevy_framegen::prelude::*;
#[derive(Component)]
pub enum Line {
    Location,
    Readout,
    Speed,
    Keys,
    Credits,
}

pub fn setup(mut commands: Commands, mut fonts: ResMut<Assets<Font>>) {
    // The embedded fallback only covers ASCII. Use the player's Czech-capable Windows font.
    let font = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .and_then(|root| std::fs::read(root.join("Fonts").join("seguisb.ttf")).ok())
        .map(|bytes| fonts.add(Font::from_bytes(bytes)))
        .unwrap_or_default();
    let panel = Color::srgba(0.009, 0.025, 0.047, 0.9);
    let aqua = Color::srgb(0.59, 0.98, 0.88);
    let mut add = |line, text: &str, size, fg, bg, left, top, right, bottom| {
        commands.spawn((
            line,
            Text::new(text),
            TextFont {
                font: font.clone().into(),
                font_size: FontSize::Px(size),
                ..default()
            },
            TextColor(fg),
            BackgroundColor(bg),
            Node {
                position_type: PositionType::Absolute,
                left,
                top,
                right,
                bottom,
                padding: UiRect::axes(px(12), px(7)),
                ..default()
            },
        ));
    };
    add(
        Line::Location,
        "AMONG THE CITY    /    PARDUBICE",
        17.,
        Color::WHITE,
        Color::srgb(0.80, 0.11, 0.075),
        px(18),
        px(18),
        Val::Auto,
        Val::Auto,
    );
    add(
        Line::Readout,
        "",
        14.,
        aqua,
        panel,
        px(18),
        px(59),
        Val::Auto,
        Val::Auto,
    );
    add(
        Line::Speed,
        "",
        22.,
        Color::WHITE,
        panel,
        Val::Auto,
        Val::Auto,
        px(18),
        px(68),
    );
    add(
        Line::Keys,
        "WASD  Jízda     Mezerník  Brzda     C  Kamera     R  Restart     B  Test FPS     F11  Celá obrazovka     H  HUD",
        13.,
        Color::WHITE,
        panel,
        px(18),
        Val::Auto,
        Val::Auto,
        px(18),
    );
    add(
        Line::Credits,
        "NVIDIA DLSS / NGX SDK  |  © OpenStreetMap contributors  |  ČÚZK",
        11.,
        Color::WHITE,
        panel,
        Val::Auto,
        px(18),
        px(18),
        Val::Auto,
    );
}

pub fn controls(
    mut commands: Commands,
    input: Res<ButtonInput<KeyCode>>,
    support: Res<FrameGenSupport>,
    mut exit: MessageWriter<AppExit>,
    mut windows: Query<&mut Window>,
    mut hud: Query<&mut Visibility, With<Line>>,
    mut low: Option<ResMut<Latency>>,
    cameras: Query<(Entity, Option<&Upscaling>, Option<&FrameGeneration>), With<Camera3d>>,
) {
    if input.just_pressed(KeyCode::Escape) {
        exit.write(AppExit::Success);
    }
    if input.just_pressed(KeyCode::KeyH) {
        for mut vis in &mut hud {
            *vis = if *vis == Visibility::Hidden {
                Visibility::Inherited
            } else {
                Visibility::Hidden
            };
        }
    }
    for mut w in &mut windows {
        if input.just_pressed(KeyCode::F11) {
            w.mode = if matches!(w.mode, WindowMode::Windowed) {
                WindowMode::BorderlessFullscreen(MonitorSelection::Current)
            } else {
                WindowMode::Windowed
            };
        }
        if input.just_pressed(KeyCode::KeyV) {
            w.present_mode = match w.present_mode {
                PresentMode::AutoVsync => PresentMode::AutoNoVsync,
                _ => PresentMode::AutoVsync,
            };
        }
    }
    for (entity, sr, fg) in &cameras {
        let mut camera = commands.entity(entity);
        if !support.dlss && sr.is_some() {
            camera.remove::<Upscaling>();
        }
        if input.just_pressed(KeyCode::KeyU) && support.dlss {
            use UpscalingQuality::*;
            let next = match sr.map(|u| u.quality) {
                None => Some(Quality),
                Some(Quality) => Some(Balanced),
                Some(Balanced) => Some(Performance),
                Some(Performance) => Some(UltraPerformance),
                Some(UltraPerformance) => Some(NativeAa),
                Some(NativeAa) => None,
            };
            if let Some(quality) = next {
                camera.insert(Upscaling {
                    technique: Technique::Dlss,
                    quality,
                    reset: true,
                    ..default()
                });
            } else {
                camera.remove::<Upscaling>();
            }
            crate::log_line(format!("DLSS request {next:?}"));
        }
        if let Some(api) = low.as_deref_mut()
            && api.available
            && input.just_pressed(KeyCode::KeyL)
            && fg.is_none()
        {
            api.configure(!api.enabled);
        }
        let max = support.max_multiplier(Technique::Dlss).min(4);
        if fg.is_some()
            && (max < 2 || !low.as_ref().is_some_and(|api| api.available && api.enabled))
        {
            camera.remove::<FrameGeneration>();
        } else if input.just_pressed(KeyCode::KeyF)
            && max >= 2
            && let Some(api) = low.as_deref_mut()
            && api.available
        {
            let next = fg.map_or(2, |f| f.multiplier + 1);
            if next > max {
                camera.remove::<FrameGeneration>();
            } else {
                if !api.enabled {
                    api.configure(true);
                }
                if api.enabled {
                    camera.insert(FrameGeneration {
                        technique: Technique::Dlss,
                        multiplier: next,
                        protect_ui: true,
                        reset: true,
                        ..default()
                    });
                }
            }
        }
    }
}

#[derive(Default)]
pub struct Meter {
    now: f32,
    frames: u32,
    last_generated: u64,
    log_at: f32,
}
pub fn update(
    time: Res<Time<Real>>,
    opts: Res<Options>,
    windows: Query<&Window>,
    mut clock: Local<Meter>,
    run: Res<crate::benchmark::Run>,
    car: Res<Driver>,
    streets: Res<Streets>,
    support: Res<FrameGenSupport>,
    stats: Res<FrameGenerationStats>,
    low: Option<Res<Latency>>,
    cameras: Query<(Option<&Upscaling>, Option<&FrameGeneration>), With<Camera3d>>,
    mut lines: Query<(&Line, &mut Text)>,
) {
    let Ok((sr, fg)) = cameras.single() else {
        return;
    };
    let vsync = if windows
        .single()
        .is_ok_and(|w| w.present_mode == PresentMode::AutoVsync)
    {
        "Zapnuto"
    } else {
        "Vypnuto"
    };
    let test = if opts.smoke { "TEST CPU   /   " } else { "" };
    let now = time.elapsed_secs();
    clock.frames += 1;
    let dt = now - clock.now;
    if dt < 0.24 {
        return;
    }
    let fps = clock.frames as f32 / dt;
    let generated = stats.generated();
    let extra = generated.saturating_sub(clock.last_generated) as f32 / dt;
    clock.now = now;
    clock.frames = 0;
    clock.last_generated = generated;
    let quality = if support.dlss {
        sr.map(|u| match u.quality {
            UpscalingQuality::NativeAa => "DLAA",
            UpscalingQuality::Balanced => "Balanced",
            UpscalingQuality::Quality => "Quality",
            UpscalingQuality::Performance => "Performance",
            UpscalingQuality::UltraPerformance => "Ultra Performance",
        })
        .unwrap_or("Vypnuto")
    } else {
        "Nedostupné"
    };
    let latency = match low.as_deref() {
        Some(api) if api.available => {
            if api.enabled {
                "Zapnuto"
            } else {
                "Vypnuto"
            }
        }
        _ => "N/A",
    };
    let generation = if support.dlss_generated_frames == 0 || latency == "N/A" {
        "N/A".to_owned()
    } else {
        fg.map_or("Vypnuto".to_owned(), |f| {
            format!("x{} (+{extra:.0} FPS)", f.multiplier)
        })
    };
    if clock.log_at + 5. < now && now < 125. {
        crate::log_line(format!(
            "{now:.1}s   game {fps:.1} fps   generated {extra:.1} fps   DLSS {quality}   FG {generation}   NVAPI {latency}"
        ));
        clock.log_at = now;
    }
    for (kind, mut text) in &mut lines {
        match kind {
            Line::Readout => {
                text.0 = format!(
                    "{test}{}   /   DX12   /   {fps:.0} FPS\n[U] DLSS  {quality}   [F] FG  {generation}\n[L] Low Latency  {latency}   [V] VSync  {vsync}",
                    opts.gpu
                )
            }
            Line::Speed => {
                let tip = if run.active {
                    run.status.as_str()
                } else if streets.margin(car.p) < 25. {
                    "OKRAJ MAPY    R  ZPĚT"
                } else if car.hit > 0. {
                    "NÁRAZ"
                } else {
                    run.status.as_str()
                };
                text.0 = format!(
                    "{tip}   {:03.0} km/h   {:.2} km",
                    car.speed.abs() * 3.6,
                    car.distance / 1000.
                );
            }
            _ => {}
        }
    }
}
