package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
	"unsafe"
)

// Exercise the actual Win32 update dialog only on the dedicated Windows runner.
// Restrict the response to the test process and the expected Yes/No buttons.
func answerUpdate(answer uintptr, done <-chan struct{}) error {
	find := user.NewProc("FindWindowExW")
	owner := user.NewProc("GetWindowThreadProcessId")
	class, title := wide("#32770"), wide("Among The City")
	deadline := time.After(15 * time.Second)
	for {
		select {
		case <-done:
			return fmt.Errorf("update returned without asking")
		case <-deadline:
			return fmt.Errorf("update prompt timed out")
		case <-time.After(60 * time.Millisecond):
		}
		var hwnd uintptr
		for {
			hwnd, _, _ = find.Call(0, hwnd, uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(title)))
			if hwnd == 0 {
				break
			}
			var pid uint32
			owner.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
			if int(pid) != os.Getpid() {
				continue
			}
			btn, _, _ := user.NewProc("GetDlgItem").Call(hwnd, answer)
			if btn == 0 {
				continue
			}
			if ok, _, e := user.NewProc("PostMessageW").Call(btn, 0x00F5, 0, 0); ok == 0 {
				return e
			}
			return nil
		}
	}
}

func TestPublishedUpdate(t *testing.T) {
	out := os.Getenv("ATC_VERIFY_INSTALLER")
	if out == "" || os.Getenv("GITHUB_ACTIONS") != "true" {
		t.Skip("requires dedicated Windows release check")
	}
	data, err := os.ReadFile("../../../public/windows-release.json")
	if err != nil {
		t.Fatal(err)
	}
	var expected release
	if err := json.Unmarshal(data, &expected); err != nil || !expected.newer(expected.Build-1) {
		t.Fatal("invalid published version", err)
	}
	var log bytes.Buffer
	version = strconv.Itoa(expected.Build)
	if update(&log) != "" || log.Len() > 0 {
		t.Fatal("latest installation prompted for an update")
	}
	version = strconv.Itoa(expected.Build - 1)
	for _, answer := range []uintptr{7, 6} {
		done := make(chan struct{})
		result := make(chan error, 1)
		go func() { result <- answerUpdate(answer, done) }()
		log.Reset()
		path := update(&log)
		close(done)
		if err := <-result; err != nil {
			t.Fatal(err, log.String())
		}
		if log.String() != "Update available "+expected.Tag+"\n" {
			t.Fatalf("unexpected manifest %q", log.String())
		}
		if answer == 7 {
			if path != "" {
				t.Fatal("decline returned an installer")
			}
			t.Log("Declined the update and kept the installed game")
			continue
		}
		if path == "" {
			t.Fatal("accepted update returned no installer")
		}
		defer os.RemoveAll(filepath.Dir(path))
		setup, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(out, setup, 0600); err != nil {
			t.Fatal(err)
		}
		t.Log("Accepted the update and downloaded", expected.Tag)
	}
}
