use crate::{Options, scene::Streets};
use bevy::prelude::*;
use bevy_framegen::prelude::*;

#[derive(Component)]
pub struct Car;
#[derive(Component)]
pub struct Wheel {
    pub front: bool,
}

#[derive(Resource)]
pub struct Driver {
    pub p: Vec2,
    pub speed: f32,
    heading: f32,
    steer: f32,
    roll: f32,
    pub distance: f32,
    view: usize,
    pub hit: f32,
}
impl Default for Driver {
    fn default() -> Self {
        Self {
            p: Vec2::new(-40., -173.6),
            speed: 0.,
            heading: 0.022,
            steer: 0.,
            roll: 0.,
            distance: 0.,
            view: 0,
            hit: 0.,
        }
    }
}
impl Driver {
    fn dir(&self) -> Vec2 {
        Vec2::from_angle(self.heading)
    }
    fn step(&mut self, streets: &Streets, gas: f32, steer: f32, brake: bool, dt: f32) {
        self.hit = (self.hit - dt).max(0.);
        self.steer += (steer - self.steer) * (dt * 8.).min(1.);
        let decel = if brake {
            18.
        } else if gas * self.speed < 0. {
            11.
        } else {
            0.65 + 0.003 * self.speed.powi(2)
        };
        if !brake && self.speed * gas >= 0. {
            self.speed += gas * dt * if gas > 0. { 6.8 } else { 4. };
        }
        self.speed =
            (self.speed.signum() * (self.speed.abs() - decel * dt).max(0.)).clamp(-11., 43.);
        let travel = self.speed * dt;
        let old = self.heading;
        self.heading += self.steer * travel * 0.185 / (1. + 0.0065 * self.speed * self.speed);
        let direction = self.dir();
        let next = self.p + direction * travel;
        if [-1.4, 0., 1.4]
            .iter()
            .any(|offset| streets.blocked(next + direction * *offset))
        {
            self.heading = old;
            self.speed *= -0.15;
            self.hit = 0.85;
        } else {
            self.p = next;
            self.distance += travel.abs();
            self.roll -= travel / 0.32;
        }
    }
}

pub fn update(
    time: Res<Time>,
    input: Res<ButtonInput<KeyCode>>,
    streets: Res<Streets>,
    opts: Res<Options>,
    run: Res<crate::benchmark::Run>,
    mut car: ResMut<Driver>,
    mut chassis: Query<&mut Transform, (With<Car>, Without<Wheel>, Without<Camera3d>)>,
    mut wheels: Query<(&Wheel, &mut Transform), Without<Camera3d>>,
    mut cameras: Query<
        (
            &mut Transform,
            Option<&mut Upscaling>,
            Option<&mut FrameGeneration>,
        ),
        With<Camera3d>,
    >,
) {
    let reset = input.just_pressed(KeyCode::KeyR) || input.just_pressed(KeyCode::KeyB);
    let change = input.just_pressed(KeyCode::KeyC);
    if reset {
        *car = Driver::default();
    }
    if change {
        car.view = (car.view + 1) % 3;
    }
    let held = |a, b| f32::from(u8::from(input.pressed(a) || input.pressed(b)));
    let gas = if opts.smoke || run.active {
        1.
    } else {
        held(KeyCode::KeyW, KeyCode::ArrowUp) - held(KeyCode::KeyS, KeyCode::ArrowDown)
    };
    let steer = if run.active {
        0.
    } else {
        held(KeyCode::KeyD, KeyCode::ArrowRight) - held(KeyCode::KeyA, KeyCode::ArrowLeft)
    };
    let dt = if opts.smoke {
        1. / 30.
    } else {
        time.delta_secs().min(0.15)
    };
    let steps = (dt * 120.).ceil().max(1.) as u32;
    for _ in 0..steps {
        car.step(
            &streets,
            gas,
            steer,
            !run.active && input.pressed(KeyCode::Space),
            dt / steps as f32,
        );
    }
    let dir = car.dir();
    let side = dir.perp();
    let elevation = |v: Vec2| streets.height(car.p + v);
    let front = elevation(dir * 1.35);
    let rear = elevation(-dir * 1.35);
    let pitch = ((front - rear) / 2.7).atan();
    let bank = ((elevation(side * 0.78) - elevation(-side * 0.78)) / 1.56).atan();
    let position = Vec3::new(car.p.x, 0.5 * (front + rear) + 0.026, car.p.y);
    let yaw = Quat::from_rotation_y(-std::f32::consts::FRAC_PI_2 - car.heading);
    for mut body in &mut chassis {
        body.translation = position;
        body.rotation = yaw * Quat::from_rotation_x(pitch) * Quat::from_rotation_z(bank);
    }
    for (wheel, mut t) in &mut wheels {
        let turn = if wheel.front { -car.steer * 0.42 } else { 0. };
        t.rotation = Quat::from_rotation_y(turn) * Quat::from_rotation_x(car.roll);
    }
    for (mut t, sr, fg) in &mut cameras {
        let (back, up, ahead) = match car.view {
            1 => (-1.6, 1.30, 11.),
            2 => (9., 7., 3.),
            _ => (8.35, 3.45, 2.4),
        };
        let forward = Vec3::new(dir.x, 0., dir.y);
        // Pull away from the station in a three-quarter view and settle behind the car.
        let blend = (1. - car.distance / 12.).clamp(0., 1.);
        let offset = if car.view == 0 {
            -4.4 * blend * blend * (3. - 2. * blend)
        } else {
            0.
        };
        let mut eye =
            position - forward * back + Vec3::Y * up + Vec3::new(side.x, 0., side.y) * offset;
        if back > 0. {
            for i in 1..=15 {
                let along = back * (i as f32 / 15.);
                if streets.blocked(car.p - dir * along + side * offset * (along / back)) {
                    eye = position - forward * (along - 0.4) + Vec3::Y * up;
                    break;
                }
            }
        }
        let target = position + forward * ahead + Vec3::Y * (0.95 + pitch * ahead * 0.6);
        *t = Transform::from_translation(eye).looking_at(target, Vec3::Y);
        if reset || change {
            if let Some(mut sr) = sr {
                sr.reset = true;
            }
            if let Some(mut fg) = fg {
                fg.reset = true;
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn real_start_street_and_braking() {
        let streets = crate::scene::District::read().unwrap().streets;
        let mut d = Driver::default();
        for _ in 0..480 {
            d.step(&streets, 1., 0., false, 1. / 120.);
        }
        assert!(d.distance > 42. && d.speed > 18. && d.hit == 0.);
        assert!((215.0..225.0).contains(&streets.height(d.p)));
        for _ in 0..240 {
            d.step(&streets, 0., 1., true, 1. / 120.);
        }
        assert!(d.speed == 0. && d.heading > 0.1);
        assert!(streets.blocked(Vec2::new(0., 100.)));
    }
}
