use bevy::prelude::*;
use bevy_framegen::prelude::*;

#[derive(Resource, Default)]
pub struct Run {
    pub active: bool,
    pub status: String,
    start: f64,
    generated: u64,
    frames: Vec<f32>,
}

fn rates(samples: &mut [f32]) -> (f32, f32) {
    let fps = samples.len() as f32 / samples.iter().sum::<f32>();
    samples.sort_unstable_by(f32::total_cmp);
    let p99 = samples[(samples.len() * 99).div_ceil(100) - 1];
    (fps, 1000. * p99)
}

pub fn sample(
    time: Res<Time<Real>>,
    input: Res<ButtonInput<KeyCode>>,
    mut run: ResMut<Run>,
    cameras: Query<(Option<&Upscaling>, Option<&FrameGeneration>), With<Camera3d>>,
    windows: Query<&Window>,
    stats: Res<FrameGenerationStats>,
) {
    let Ok(window) = windows.single() else { return };
    let now = time.elapsed_secs_f64();
    if input.just_pressed(KeyCode::KeyB) {
        *run = Run {
            active: true,
            status: "Měření FPS".into(),
            start: now,
            generated: stats.generated(),
            ..default()
        };
        return;
    }
    if !run.active {
        return;
    }
    let interrupted = [
        KeyCode::KeyR,
        KeyCode::KeyC,
        KeyCode::KeyU,
        KeyCode::KeyF,
        KeyCode::KeyL,
        KeyCode::KeyV,
        KeyCode::F11,
    ];
    if !window.focused || interrupted.iter().any(|key| input.just_pressed(*key)) {
        *run = Run::default();
        return;
    }
    let elapsed = now - run.start;
    if elapsed < 1. {
        run.generated = stats.generated();
        return;
    }
    run.frames.push(time.delta_secs());
    run.status = format!("Měření FPS    {:.1} s", (8. - elapsed).max(0.));
    if elapsed < 8. {
        return;
    }
    let interval = run.frames.iter().sum::<f32>();
    let (fps, p99) = rates(&mut run.frames);
    let generated = stats.generated().saturating_sub(run.generated) as f32 / interval;
    run.status = format!("Průměr {fps:.1} FPS    P99 {p99:.1} ms");
    let Ok((sr, fg)) = cameras.single() else {
        return;
    };
    crate::log_line(format!(
        "Benchmark {}x{} / {:?} / DLSS {:?} / FG {:?} / {:.1} generated fps / {}",
        window.physical_width(),
        window.physical_height(),
        window.present_mode,
        sr.map(|u| u.quality),
        fg.map(|g| g.multiplier),
        generated,
        run.status
    ));
    run.active = false;
}

#[test]
fn outlier_frame_time() {
    let mut frames = vec![0.01; 100];
    frames[0] = 0.04;
    frames[1] = 0.02;
    let (fps, p99) = rates(&mut frames);
    assert!((fps - 96.1538).abs() < 0.01 && (p99 - 20.).abs() < 0.001);
}
