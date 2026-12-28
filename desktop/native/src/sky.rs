use bevy::{
    asset::RenderAssetUsages,
    light::{EnvironmentMapLight, Skybox},
    prelude::*,
    render::render_resource::{
        Extent3d, TextureDimension, TextureFormat, TextureViewDescriptor, TextureViewDimension,
    },
};

// Generate one continuous, static sky. Cloud sampling costs nothing on the driving path.
fn noise(p: Vec2) -> f32 {
    let cell = p.floor().as_ivec2();
    let t = p - p.floor();
    let t = t * t * (Vec2::splat(3.) - 2. * t);
    let at = |x: i32, y: i32| {
        let mut h = ((cell.x + x) as u32).wrapping_mul(0x87bd_14ad)
            ^ ((cell.y + y) as u32).wrapping_mul(0x21ba_7341);
        h = (h ^ (h >> 15)).wrapping_mul(0xaf31_d1ef);
        (h ^ (h >> 13)) as f32 / u32::MAX as f32
    };
    at(0, 0)
        .lerp(at(1, 0), t.x)
        .lerp(at(0, 1).lerp(at(1, 1), t.x), t.y)
}

fn sky(d: Vec3) -> Vec3 {
    let h = d.y.clamp(0., 1.);
    let horizon = Vec3::new(0.70, 0.84, 0.99);
    let zenith = Vec3::new(0.035, 0.23, 0.65);
    let mut color = horizon.lerp(zenith, (h * 2.7).sqrt().min(1.));
    if h > 0.02 {
        let p = d.xz() / (h + 0.07) * 0.82;
        let f =
            0.56 * noise(p) + 0.26 * noise(2.1 * p) + 0.13 * noise(4.5 * p) + 0.05 * noise(9. * p);
        let clouds = ((f - 0.53) * 5.5).clamp(0., 1.) * ((h - 0.02) * 13.).min(1.);
        color = color.lerp(Vec3::new(1., 0.965, 0.91), clouds * 0.88);
    }
    color
}

pub fn daylight(images: &mut Assets<Image>) -> (Skybox, EnvironmentMapLight) {
    const SIZE: u32 = 256;
    let mut data = Vec::with_capacity((SIZE * SIZE * 24) as usize);
    let axis = |v: u32| (v as f32 + 0.5) * 2. / SIZE as f32 - 1.;
    for face in 0..6 {
        for y in 0..SIZE {
            for x in 0..SIZE {
                let (u, v) = (axis(x), axis(y));
                let ray = match face {
                    0 => Vec3::new(1., -v, -u),
                    1 => Vec3::new(-1., -v, u),
                    2 => Vec3::new(u, 1., v),
                    3 => Vec3::new(u, -1., -v),
                    4 => Vec3::new(u, -v, 1.),
                    _ => Vec3::new(-u, -v, -1.),
                };
                data.extend(sky(ray.normalize()).to_array().map(|f| (255. * f) as u8));
                data.push(255);
            }
        }
    }
    let mut cube = Image::new(
        Extent3d {
            width: SIZE,
            height: SIZE,
            depth_or_array_layers: 6,
        },
        TextureDimension::D2,
        data,
        TextureFormat::Rgba8Unorm,
        RenderAssetUsages::RENDER_WORLD,
    );
    cube.texture_view_descriptor = Some(TextureViewDescriptor {
        dimension: Some(TextureViewDimension::Cube),
        ..default()
    });
    let image = images.add(cube);
    let light = EnvironmentMapLight::hemispherical_gradient(
        images,
        Color::srgb(0.58, 0.78, 1.),
        Color::srgb(0.79, 0.84, 0.90),
        Color::srgb(0.32, 0.29, 0.27),
    )
    .with_intensity(490.);
    (
        Skybox {
            image: Some(image),
            brightness: 1500.,
            ..default()
        },
        light,
    )
}
