package main

import (
	"os"
	"os/exec"
	"syscall"
	"unsafe"
)

func main() {
	local := os.Getenv("LOCALAPPDATA")
	roots := []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), local}
	if launch(local, roots, (*exec.Cmd).Start) {
		return
	}
	title, _ := syscall.UTF16PtrFromString("Among The City")
	message, _ := syscall.UTF16PtrFromString("Hru se nepodařilo spustit. Zkontroluj, že máš nainstalovaný Google Chrome nebo Microsoft Edge a můžeš zapisovat do svého uživatelského profilu.")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0,
		uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), 0x10)
	os.Exit(1)
}
