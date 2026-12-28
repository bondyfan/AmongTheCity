// Device setup adapted from bevy_framegen 0.2 (see LICENSE-framegen.txt).
use bevy::render::{
    renderer::{
        RenderAdapter, RenderAdapterInfo, RenderDevice, RenderInstance, RenderQueue,
        raw_vulkan_init::AdditionalVulkanFeatures,
    },
    settings::{RenderCreation, WgpuSettings},
};
use wgpu::{Backends, DeviceType, hal::api::Dx12};

fn rank(vendor: u32, kind: DeviceType, name: &str) -> u8 {
    match kind {
        DeviceType::Cpu => 0,
        _ if vendor == 0x10de && name.to_ascii_uppercase().contains("RTX") => 5,
        DeviceType::DiscreteGpu => 4,
        DeviceType::IntegratedGpu => 2,
        _ => 1,
    }
}

pub async fn init(
    smoke: bool,
    strict: bool,
) -> Result<(RenderCreation, String, Option<crate::latency::Latency>), String> {
    let settings = WgpuSettings::default();
    let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
    desc.backends = Backends::DX12;
    desc.flags = settings.instance_flags | wgpu::InstanceFlags::VALIDATION_INDIRECT_CALL;
    desc.backend_options.dx12.shader_compiler = settings.dx12_shader_compiler.clone();
    let instance = wgpu::Instance::new(desc);
    let mut candidates = Vec::new();
    for adapter in instance.enumerate_adapters(Backends::DX12).await {
        let info = adapter.get_info();
        let rating = rank(info.vendor, info.device_type, &info.name);
        // SAFETY: only query the DXGI descriptor while the wgpu adapter is borrowed.
        let dxgi = unsafe {
            adapter
                .as_hal::<Dx12>()
                .and_then(|a| a.raw_adapter().GetDesc2().ok())
        };
        let Some(dxgi) = dxgi else { continue };
        crate::log_line(format!(
            "Found {} / {:?} / {} MiB",
            info.name,
            info.device_type,
            dxgi.DedicatedVideoMemory >> 20
        ));
        if (rating > 0 || smoke) && (!strict || rating == 5) {
            candidates.push((
                (rating, dxgi.DedicatedVideoMemory),
                dxgi.AdapterLuid,
                adapter,
            ));
        }
    }
    let (_, expected, adapter) = candidates.into_iter().max_by_key(|x| x.0).ok_or_else(|| {
        if strict {
            "Windows nenabízí kompatibilní RTX přes DirectX 12."
        } else {
            "Windows nenabízí kompatibilní grafickou kartu pro WebGPU a DirectX 12."
        }
        .to_owned()
    })?;
    let info = adapter.get_info();
    let mut features = adapter.features();
    if info.device_type == DeviceType::DiscreteGpu {
        features.remove(wgpu::Features::MAPPABLE_PRIMARY_BUFFERS);
    }
    if let Some(disabled) = settings.disabled_features {
        features.remove(disabled);
    }
    features |= settings.features;
    let (device, queue) = adapter
        .request_device(&wgpu::DeviceDescriptor {
            label: Some("Among The City"),
            required_features: features,
            required_limits: adapter.limits(),
            // SAFETY: mirror the feature set used by Bevy's native renderer.
            experimental_features: unsafe { wgpu::ExperimentalFeatures::enabled() },
            memory_hints: settings.memory_hints,
            trace: wgpu::Trace::Off,
        })
        .await
        .map_err(|e| format!("{}: {e}", info.name))?;
    let actual = device.adapter_info();
    // SAFETY: compare the ID of the actual D3D12 device with the selected DXGI adapter.
    let luid = unsafe {
        device
            .as_hal::<Dx12>()
            .ok_or("Chybí D3D12 zařízení")?
            .raw_device()
            .GetAdapterLuid()
    };
    if actual.backend != wgpu::Backend::Dx12
        || (luid.HighPart, luid.LowPart) != (expected.HighPart, expected.LowPart)
    {
        return Err("DXGI a DirectX 12 hlásí odlišnou grafickou kartu.".to_owned());
    }
    crate::log_line(format!(
        "WebGPU / {:?} / {} / LUID {:08x}:{:08x} verified",
        actual.backend, actual.name, luid.HighPart, luid.LowPart
    ));
    let latency = if actual.vendor == 0x10de {
        crate::latency::Latency::open(&device)
    } else {
        None
    };
    Ok((
        RenderCreation::manual(
            RenderDevice::from(device),
            RenderQueue::new(queue),
            RenderAdapterInfo::new(info),
            RenderAdapter::new(adapter),
            RenderInstance::new(instance),
            AdditionalVulkanFeatures::default(),
        ),
        actual.name,
        latency,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hybrid_laptop() {
        let intel = rank(0x8086, DeviceType::IntegratedGpu, "Intel UHD");
        let rtx = rank(
            0x10de,
            DeviceType::DiscreteGpu,
            "NVIDIA GeForce RTX 4070 Laptop GPU",
        );
        let amd = rank(0x1002, DeviceType::DiscreteGpu, "RX");
        assert!(rtx > amd && amd > intel && intel > 0);
        assert_eq!(
            rank(0x1414, DeviceType::Cpu, "Microsoft Basic Render Driver"),
            0
        );
    }
}
