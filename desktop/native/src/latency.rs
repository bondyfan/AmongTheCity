// NVAPI D3D sleep control. See LICENSE-nvapi.txt and NVIDIA/nvapi nvapi.h.
// This software contains source code provided by NVIDIA Corporation.
use bevy::prelude::*;
use std::ffi::c_void;
use windows::{
    Win32::{
        Foundation::{FreeLibrary, HMODULE},
        Graphics::Direct3D12::ID3D12Device,
        System::LibraryLoader::{GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW},
    },
    core::{Interface, s, w},
};

#[repr(C)]
struct SleepModeV1 {
    version: u32,
    low_latency: u8,
    boost: u8,
    padding: [u8; 2],
    minimum_interval_us: u32,
    use_markers: u8,
    min_queue_time: u8,
    reserved: [u8; 30],
}
const _: () = assert!(size_of::<SleepModeV1>() == 44);
type Query = unsafe extern "C" fn(u32) -> *const c_void;
type Lifecycle = unsafe extern "C" fn() -> i32;
type SetMode = unsafe extern "C" fn(*mut c_void, *mut SleepModeV1) -> i32;
type Sleep = unsafe extern "C" fn(*mut c_void) -> i32;

#[derive(Resource)]
pub struct Latency {
    device: ID3D12Device,
    library: usize,
    unload: Lifecycle,
    set: SetMode,
    sleep: Sleep,
    pub enabled: bool,
    pub available: bool,
}

impl Latency {
    pub fn open(device: &wgpu::Device) -> Option<Self> {
        // SAFETY: take a COM reference and load only the installed driver's system DLL.
        unsafe {
            let device = device
                .as_hal::<wgpu::hal::api::Dx12>()?
                .raw_device()
                .clone();
            let module =
                LoadLibraryExW(w!("nvapi64.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).ok()?;
            let result = (|| {
                let query: Query =
                    std::mem::transmute(GetProcAddress(module, s!("nvapi_QueryInterface"))?);
                let [init, unload, set, sleep] =
                    [0x0150e828, 0xd22bdd7e, 0xac1ca9e0, 0x852cd1d2].map(|id| query(id));
                if [init, unload, set, sleep].iter().any(|ptr| ptr.is_null()) {
                    return None;
                }
                // Signatures and IDs from nvapi.h and nvapi_interface.h, NVAPI V1, Windows x64.
                let init: Lifecycle = std::mem::transmute(init);
                if init() != 0 {
                    return None;
                }
                Some(Self {
                    device,
                    library: module.0 as usize,
                    unload: std::mem::transmute(unload),
                    set: std::mem::transmute(set),
                    sleep: std::mem::transmute(sleep),
                    enabled: false,
                    available: true,
                })
            })();
            if result.is_none() {
                let _ = FreeLibrary(module);
            }
            result
        }
    }
    pub fn configure(&mut self, enabled: bool) {
        let mut mode = SleepModeV1 {
            version: 0x10000 | size_of::<SleepModeV1>() as u32,
            low_latency: u8::from(enabled),
            boost: 0,
            padding: [0; 2],
            minimum_interval_us: 0,
            use_markers: 0,
            min_queue_time: 0,
            reserved: [0; 30],
        };
        // SAFETY: functions are only used while the library and COM device are alive.
        let result = unsafe { (self.set)(self.device.as_raw(), &mut mode) };
        self.available = result == 0;
        self.enabled = enabled && self.available;
        crate::log_line(format!(
            "NVAPI low latency {} (status {result})",
            self.enabled
        ));
    }
}
pub fn before_input(api: Option<ResMut<Latency>>) {
    let Some(mut api) = api else { return };
    // SAFETY: once per simulation frame, before Bevy samples the input.
    if api.available && unsafe { (api.sleep)(api.device.as_raw()) } != 0 {
        api.configure(false);
        api.available = false;
    }
}
impl Drop for Latency {
    fn drop(&mut self) {
        if self.enabled {
            self.configure(false);
        }
        // SAFETY: release exactly the references taken by open().
        unsafe {
            (self.unload)();
            let _ = FreeLibrary(HMODULE(self.library as *mut c_void));
        }
    }
}
