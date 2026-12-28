package main

import (
	"archive/zip"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var hash, size string
var user = syscall.NewLazyDLL("user32.dll")
var check = len(os.Args) == 2 && os.Args[1] == "--check"

func wide(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		if !check {
			user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(err.Error()))), uintptr(unsafe.Pointer(wide("Among The City"))), 0x10)
		}
		os.Exit(1)
	}
}

// Pump Windows messages during the initial one-time unpack. No elevated
// permissions, installer service, registry keys or changes to GPU settings.
func splash(done <-chan struct{}, closed chan<- struct{}) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	defer close(closed)
	if check {
		return
	}
	metrics := user.NewProc("GetSystemMetrics")
	w, _, _ := metrics.Call(0)
	h, _, _ := metrics.Call(1)
	hwnd, _, _ := user.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(wide("STATIC"))),
		uintptr(unsafe.Pointer(wide("Among The City     /     Připravuji hru pro Windows…"))), 0x90000201, (w-520)/2, (h-80)/2, 520, 80, 0, 0, 0, 0)
	if hwnd == 0 {
		return
	}
	defer user.NewProc("DestroyWindow").Call(hwnd)
	var msg [10]uintptr

	peek, dispatch := user.NewProc("PeekMessageW"), user.NewProc("DispatchMessageW")
	for {
		select {
		case <-done:
			return
		case <-time.After(32 * time.Millisecond):
		}
		for {
			ok, _, _ := peek.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0, 1)
			if ok == 0 {
				break
			}
			dispatch.Call(uintptr(unsafe.Pointer(&msg)))
		}
	}
}

func prepare(root string) (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	n, err := strconv.ParseInt(size, 10, 64)
	if err != nil || n < 1 || len(hash) != 64 {
		return "", fmt.Errorf("Neúplný soubor EXE.")
	}
	target := filepath.Join(root, hash[:16])
	marker := filepath.Join(target, "ready")
	if b, e := os.ReadFile(marker); e == nil && string(b) == hash {
		return target, nil
	}
	file, err := os.Open(exe)
	if err != nil {
		return "", err
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil {
		return "", err
	}
	blob := io.NewSectionReader(file, st.Size()-n, n)
	digest := sha256.New()
	if _, err = io.Copy(digest, blob); err != nil {
		return "", err
	}
	if fmt.Sprintf("%x", digest.Sum(nil)) != hash {
		return "", fmt.Errorf("Poškozené soubory hry. Stáhni EXE znovu.")
	}
	archive, err := zip.NewReader(blob, n)
	if err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(root, "unpack-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	for _, f := range archive.File {
		if !filepath.IsLocal(f.Name) || !f.Mode().IsRegular() {
			return "", fmt.Errorf("Neplatný soubor hry.")
		}
		path := filepath.Join(tmp, f.Name)
		if err = os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			return "", err
		}
		src, err := f.Open()
		if err != nil {
			return "", err
		}
		dst, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
		if err != nil {
			src.Close()
			return "", err
		}
		_, err = io.Copy(dst, src)
		src.Close()
		end := dst.Close()
		if err != nil {
			return "", err
		}
		if end != nil {
			return "", end
		}
	}
	if err = os.WriteFile(filepath.Join(tmp, "ready"), []byte(hash), 0644); err != nil {
		return "", err
	}
	if err = os.Rename(tmp, target); err != nil {
		if b, e := os.ReadFile(marker); e != nil || string(b) != hash {
			return "", err
		}
	}
	return target, nil
}

func run() error {
	base, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	root := filepath.Join(base, "AmongTheCity", "NativeTest")
	if err = os.MkdirAll(root, 0755); err != nil {
		return err
	}
	done, closed := make(chan struct{}), make(chan struct{})
	go splash(done, closed)
	dir, err := prepare(root)
	close(done)
	<-closed
	if err != nil {
		return err
	}
	path := filepath.Join(root, "start.log")
	log, err := os.Create(path)
	if err != nil {
		return err
	}
	defer log.Close()
	args := []string{"--max-old-space-size=3072", "desktop/native/main.mjs"}
	if check {
		args = append(args, "--check", "--warp")
	}
	cmd := exec.Command(filepath.Join(dir, "node.exe"), args...)
	cmd.Dir = dir
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x08000000}
	for _, v := range os.Environ() {
		k := strings.ToUpper(strings.SplitN(v, "=", 2)[0])
		if k != "NODE_OPTIONS" && k != "NODE_PATH" && k != "GPU_DIST" && k != "SDL_DIST" && k != "ATC_OUTPUT" {
			cmd.Env = append(cmd.Env, v)
		}
	}
	cmd.Env = append(cmd.Env, "ATC_OUTPUT="+root)
	cmd.Stdout = log
	cmd.Stderr = log
	if err = cmd.Run(); err != nil {
		log.Close()
		detail := ""
		if data, e := os.ReadFile(path); e == nil {
			for _, line := range strings.Split(string(data), "\n") {
				if strings.Contains(line, "Error:") {
					detail = line
					break
				}
			}
		}
		return fmt.Errorf("Hra se zastavila (%v).\n%s\n\nPodrobnosti najdeš v souboru\n%s", err, detail, path)
	}
	return nil
}
