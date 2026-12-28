package main

import (
	"image/jpeg"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

// The first frame belongs to the installed launcher. Keep the artwork
// visible through driver enumeration until SDL confirms a presented frame.
func splash(dir, ready string, done <-chan struct{}) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	f, err := os.Open(filepath.Join(dir, "welcome.jpg"))
	if err != nil {
		return
	}
	art, err := jpeg.Decode(f)
	f.Close()
	if err != nil {
		return
	}
	w, h := art.Bounds().Dx(), art.Bounds().Dy()
	pixels := make([]uint32, w*h)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r, g, b, _ := art.At(x, y).RGBA()
			pixels[y*w+x] = ((r >> 8) << 16) | ((g >> 8) << 8) | (b >> 8)
		}
	}
	header := [10]uint32{40, uint32(w), uint32(-h), 0x00200001}
	metrics := user.NewProc("GetSystemMetrics")
	sw, _, _ := metrics.Call(0)
	sh, _, _ := metrics.Call(1)
	width := min(sw*9/10, sh*16/20, uintptr(w))
	height := width * 9 / 16
	hwnd, _, _ := user.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(wide("STATIC"))),
		uintptr(unsafe.Pointer(wide("Among The City"))), 0x90000000, (sw-width)/2, (sh-height)/2, width, height, 0, 0, 0, 0)
	if hwnd == 0 {
		return
	}
	defer user.NewProc("DestroyWindow").Call(hwnd)
	gdi := syscall.NewLazyDLL("gdi32.dll")
	dc, _, _ := user.NewProc("GetDC").Call(hwnd)
	defer user.NewProc("ReleaseDC").Call(hwnd, dc)
	blit := gdi.NewProc("StretchDIBits")
	peek, dispatch := user.NewProc("PeekMessageW"), user.NewProc("DispatchMessageW")
	var msg [10]uintptr
	offset := 0
	for {
		if _, err := os.Stat(ready); err == nil {
			return
		}
		for {
			ok, _, _ := peek.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0, 1)
			if ok == 0 {
				break
			}
			dispatch.Call(uintptr(unsafe.Pointer(&msg)))
		}
		n := progress.Load()
		for y := h - 48; y < h-43; y++ {
			for x := 54; x < w-54; x++ {
				color := uint32(0x443b3c)
				if n == 0 && (x+offset)%(w-108) < 180 || n > 0 && int64(x-54)*100000 <= int64(w-108)*n {
					color = 0xff9951
				}
				pixels[y*w+x] = color
			}
		}
		offset = (offset + w - 120) % (w - 108)
		blit.Call(dc, 0, 0, width, height, 0, 0, uintptr(w), uintptr(h), uintptr(unsafe.Pointer(&pixels[0])), uintptr(unsafe.Pointer(&header)), 0, 0x00CC0020)
		select {
		case <-done:
			return
		case <-time.After(33 * time.Millisecond):
		}
	}
}
