// Among The City is streamed from its official origin, including game updates.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
)

const game = "https://amongthecity.pages.dev/?desktop=windows"

type engine struct {
	name string
	path string
}

func browsers(local string) []engine {
	chrome := engine{"Chrome", filepath.Join("Google", "Chrome", "Application", "chrome.exe")}
	edge := engine{"Edge", filepath.Join("Microsoft", "Edge", "Application", "msedge.exe")}
	// Keep using the original profile if Chrome was installed after the first launch.
	if exists(filepath.Join(local, edge.name, "Local State")) && !exists(filepath.Join(local, chrome.name, "Local State")) {
		return []engine{edge, chrome}
	}
	return []engine{chrome, edge}
}

func exists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}

// Chromium hands new windows to an existing process for that profile. A private
// data directory lets this window start with its own GPU preference even when
// the player's browser is already running. Never mix Edge and Chrome storage.
func launch(local string, roots []string, start func(*exec.Cmd) error) bool {
	if !filepath.IsAbs(local) {
		return false
	}
	base := filepath.Join(local, "AmongTheCity")
	for _, browser := range browsers(base) {
		for _, root := range roots {
			if !filepath.IsAbs(root) {
				continue
			}
			binary := filepath.Join(root, browser.path)
			if !exists(binary) {
				continue
			}
			profile := filepath.Join(base, browser.name)
			if os.MkdirAll(profile, 0700) != nil {
				continue
			}
			cmd := exec.Command(binary, "--user-data-dir="+profile,
				"--force-high-performance-gpu", "--no-first-run", "--no-default-browser-check",
				"--disable-background-mode", "--start-maximized", "--app="+game)
			cmd.Dir = filepath.Dir(binary)
			if start(cmd) == nil {
				return true
			}
		}
	}
	return false
}
