package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var user = syscall.NewLazyDLL("user32.dll")
var kernel = syscall.NewLazyDLL("kernel32.dll")
var check = len(os.Args) == 2 && (os.Args[1] == "--check" || os.Args[1] == "--check-menu")

func wide(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func dialog(message string, flags uintptr) uintptr {
	r, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(message))), uintptr(unsafe.Pointer(wide("Among The City"))), flags|0x10000)
	return r
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		if !check {
			dialog(err.Error(), 0x10)
		}
		os.Exit(1)
	}
}
func run() error {
	start := time.Now()
	base, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	dir := filepath.Dir(exe)
	mutex, _, e := kernel.NewProc("CreateMutexW").Call(0, 0, uintptr(unsafe.Pointer(wide("AmongTheCityNativePlayer"))))
	if mutex == 0 {
		return e
	}
	defer kernel.NewProc("CloseHandle").Call(mutex)
	if e == syscall.ERROR_ALREADY_EXISTS {
		return fmt.Errorf("Hra už běží. Přepni se do jejího okna.")
	}
	root := filepath.Join(base, "AmongTheCity", "NativeTest")
	if check {
		root = filepath.Join(root, "check")
	}
	if err = os.MkdirAll(root, 0755); err != nil {
		return err
	}
	path := filepath.Join(root, "start.log")
	log, err := os.Create(path)
	if err != nil {
		return err
	}
	defer log.Close()
	fmt.Fprintln(log, "Start", version, start.Format(time.RFC3339))
	ready := filepath.Join(root, fmt.Sprintf("ready-%d", os.Getpid()))
	os.Remove(ready)
	defer os.Remove(ready)
	done := make(chan struct{})
	defer close(done)
	if !check {
		go splash(dir, ready, done)
		if setup := update(log); setup != "" {
			return exec.Command(setup, "/SP-", "/NORESTART").Start()
		}
	}
	args := []string{"--max-old-space-size=3072", "desktop/native/main.mjs"}
	if check {
		args = append(args, os.Args[1], "--warp")
	}
	cmd := exec.Command(filepath.Join(dir, "node.exe"), args...)
	cmd.Dir = dir
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x08000000}
	for _, v := range os.Environ() {
		k := strings.ToUpper(strings.SplitN(v, "=", 2)[0])
		if !strings.HasPrefix(k, "NODE_") && !strings.HasPrefix(k, "ATC_") && k != "GPU_DIST" && k != "SDL_DIST" {
			cmd.Env = append(cmd.Env, v)
		}
	}
	cmd.Env = append(cmd.Env, "ATC_OUTPUT="+root, "ATC_READY="+ready)
	cmd.Stdout = log
	cmd.Stderr = log
	fmt.Fprintln(log, "Starting runtime", time.Since(start))
	err = cmd.Run()
	if _, stat := os.Stat(ready); stat != nil && err == nil {
		err = fmt.Errorf("okno hry se neotevřelo")
	}
	if err != nil {
		detail := ""
		if data, e := os.ReadFile(path); e == nil {
			for _, line := range strings.Split(string(data), "\n") {
				if strings.Contains(line, "Error:") && len(line) < 400 {
					detail = line
					break
				}
			}
		}
		return fmt.Errorf("Hra se zastavila (%v).\n%s\n\nPodrobnosti najdeš v souboru\n%s", err, detail, path)
	}
	return nil
}
