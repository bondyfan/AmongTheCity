use crate::drive::{Car, Wheel};
use bevy::{
    asset::RenderAssetUsages,
    light::NotShadowCaster,
    prelude::*,
    render::render_resource::{Extent3d, PrimitiveTopology, TextureDimension, TextureFormat},
};
use flate2::read::GzDecoder;
use std::io::{Cursor, Error, Read, Result};

#[derive(Resource)]
pub struct Streets {
    origin: Vec2,
    cols: usize,
    rows: usize,
    heights: Vec<f32>,
    segments: Vec<(Vec2, Vec2)>,
}
impl Streets {
    pub fn height(&self, p: Vec2) -> f32 {
        let d = (p - self.origin).clamp(
            Vec2::ZERO,
            Vec2::new(self.cols as f32 - 1.01, self.rows as f32 - 1.01),
        );
        let i = d.x as usize + (d.y as usize) * self.cols;
        let row = |i: usize| self.heights[i].lerp(self.heights[i + 1], d.x.fract());
        row(i).lerp(row(i + self.cols), d.y.fract())
    }
    pub fn margin(&self, p: Vec2) -> f32 {
        let d = p - self.origin;
        d.min_element()
            .min(self.cols as f32 - 1. - d.x)
            .min(self.rows as f32 - 1. - d.y)
    }
    pub fn blocked(&self, p: Vec2) -> bool {
        self.margin(p) < 3.
            || self.segments.iter().any(|&(a, b)| {
                if (a.x - p.x).min(b.x - p.x) > 1.
                    || (a.x - p.x).max(b.x - p.x) < -1.
                    || (a.y - p.y).min(b.y - p.y) > 1.
                    || (a.y - p.y).max(b.y - p.y) < -1.
                {
                    return false;
                }
                let edge = b - a;
                let f = ((p - a).dot(edge) / edge.length_squared().max(0.001)).clamp(0., 1.);
                p.distance_squared(a + edge * f) < 0.95
            })
    }
}
pub struct District {
    pub streets: Streets,
    axles: [Vec3; 4],
    images: Vec<Image>,
    batches: Vec<(usize, Mesh)>,
}
struct Reader(Cursor<Vec<u8>>);
impl Reader {
    fn bytes<const N: usize>(&mut self) -> Result<[u8; N]> {
        let mut b = [0; N];
        self.0.read_exact(&mut b)?;
        Ok(b)
    }
    fn int(&mut self) -> Result<i32> {
        Ok(i32::from_le_bytes(self.bytes()?))
    }
    fn count(&mut self, max: usize) -> Result<usize> {
        let v = self.int()? as usize;
        if v > max {
            return Err(Error::other("Invalid scene length"));
        }
        Ok(v)
    }
    fn float(&mut self) -> Result<f32> {
        let f = f32::from_le_bytes(self.bytes()?);
        if !f.is_finite() {
            return Err(Error::other("Non-finite coordinate"));
        }
        Ok(f)
    }
    fn texture(&mut self) -> Result<Image> {
        let width = self.count(4096)? as u32;
        let height = self.count(4096)? as u32;
        let mut data = vec![0; (width * height * 4) as usize];
        self.0.read_exact(&mut data)?;
        Ok(Image::new(
            Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            TextureDimension::D2,
            data,
            TextureFormat::Rgba8UnormSrgb,
            RenderAssetUsages::RENDER_WORLD,
        ))
    }
    fn mesh(&mut self, count: usize) -> Result<Mesh> {
        let mut pos = Vec::with_capacity(count);
        let mut norm = Vec::with_capacity(count);
        let mut col = Vec::with_capacity(count);
        let mut uv = Vec::with_capacity(count);
        for _ in 0..count {
            pos.push([self.float()?, self.float()?, self.float()?]);
            norm.push(self.bytes::<3>()?.map(|x| (x as i8) as f32 / 127.));
            let [r, g, b] = self.bytes::<3>()?.map(|x| (x as f32 / 255.).powi(2));
            col.push([r, g, b, 1.]);
            uv.push([
                u16::from_le_bytes(self.bytes()?) as f32 / 65535.,
                u16::from_le_bytes(self.bytes()?) as f32 / 65535.,
            ]);
        }
        Ok(Mesh::new(
            PrimitiveTopology::TriangleList,
            RenderAssetUsages::RENDER_WORLD,
        )
        .with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, pos)
        .with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, norm)
        .with_inserted_attribute(Mesh::ATTRIBUTE_COLOR, col)
        .with_inserted_attribute(Mesh::ATTRIBUTE_UV_0, uv))
    }
}
impl District {
    pub fn read() -> Result<Self> {
        let mut raw = Vec::new();
        GzDecoder::new(&include_bytes!("../pardubice.atc.gz")[..])
            .take(200 * 1024 * 1024)
            .read_to_end(&mut raw)?;
        let mut r = Reader(Cursor::new(raw));
        if &r.bytes::<8>()? != b"ATCWIN01" {
            return Err(Error::other("Missing ATCWIN01 header"));
        }
        let origin = Vec2::new(r.int()? as f32, r.int()? as f32);
        let cols = r.count(2048)?;
        let rows = r.count(2048)?;
        let heights = (0..cols * rows)
            .map(|_| r.float())
            .collect::<Result<Vec<_>>>()?;
        let mut segments = Vec::new();
        for _ in 0..r.count(100_000)? {
            segments.push((
                Vec2::new(r.float()?, r.float()?),
                Vec2::new(r.float()?, r.float()?),
            ));
        }
        let streets = Streets {
            origin,
            cols,
            rows,
            heights,
            segments,
        };
        let mut axles = [Vec3::ZERO; 4];
        for p in &mut axles {
            *p = Vec3::new(r.float()?, r.float()?, r.float()?);
        }
        let images = vec![r.texture()?, r.texture()?];
        let mut batches = Vec::new();
        let mut vertices = 0;
        for _ in 0..r.count(1024)? {
            let kind = r.count(9)?;
            let count = r.count(2_000_000)?;
            vertices += count;
            batches.push((kind, r.mesh(count)?));
        }
        if r.0.position() != r.0.get_ref().len() as u64
            || vertices < 1_000_000
            || vertices % 3 != 0
            || !(2..=8).all(|kind| batches.iter().any(|(t, _)| *t == kind))
        {
            return Err(Error::other("Incomplete Pardubice or vehicle geometry"));
        }
        crate::log_line(format!(
            "Pardubice: {} triangles, {} batches, {} collision segments",
            vertices / 3,
            batches.len(),
            streets.segments.len()
        ));
        Ok(Self {
            streets,
            axles,
            images,
            batches,
        })
    }
}

#[derive(Resource)]
pub struct Scene(pub Option<District>);

pub fn spawn(
    mut commands: Commands,
    mut scene: ResMut<Scene>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut images: ResMut<Assets<Image>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
) {
    let District {
        streets,
        axles,
        images: maps,
        batches,
    } = scene.0.take().unwrap();
    let textures: Vec<_> = maps.into_iter().map(|img| images.add(img)).collect();
    let palette: Vec<_> = (0..10)
        .map(|t| {
            materials.add(StandardMaterial {
                base_color_texture: match t {
                    1 => Some(textures[0].clone()),
                    4 => Some(textures[1].clone()),
                    _ => None,
                },
                alpha_mode: if t == 4 {
                    AlphaMode::Mask(0.45)
                } else {
                    AlphaMode::Opaque
                },
                depth_bias: if t == 4 {
                    4.0
                } else if t == 3 {
                    2.0
                } else {
                    0.
                },
                metallic: if t == 2 { 0.25 } else { 0. },
                perceptual_roughness: match t {
                    2 => 0.27,
                    3 => 0.12,
                    5..=8 => 0.57,
                    _ => 0.88,
                },
                cull_mode: None,
                double_sided: true,
                ..default()
            })
        })
        .collect();
    let car = commands
        .spawn((Car, Transform::default(), Visibility::default()))
        .id();
    for (kind, mesh) in batches {
        let mut e = commands.spawn((
            Mesh3d(meshes.add(mesh)),
            MeshMaterial3d(palette[kind].clone()),
        ));
        if (2..=8).contains(&kind) {
            e.insert(ChildOf(car));
        }
        if (5..=8).contains(&kind) {
            e.insert((
                Wheel { front: kind < 7 },
                Transform::from_translation(axles[kind - 5]),
            ));
        }
        if kind == 9 {
            e.insert(NotShadowCaster);
        }
    }
    commands.insert_resource(streets);
}
