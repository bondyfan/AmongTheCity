package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
)

func file(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
}

func TestLaunch(t *testing.T) {
	root := t.TempDir()
	local := filepath.Join(root, "Hráč 1")
	system := filepath.Join(root, "Program Files (x86)")
	roots := []string{"", "relative", system, local}
	chrome, edge := browsers(local)[0], browsers(local)[1]
	browser := filepath.Join(local, chrome.path)
	fallback := filepath.Join(system, edge.path)
	var calls []*exec.Cmd
	record := func(cmd *exec.Cmd) error { calls = append(calls, cmd); return nil }
	if launch(local, roots, record) || len(calls) != 0 {
		t.Fatal("started without a browser")
	}
	file(t, fallback)
	file(t, browser)
	if launch("", roots, record) || !launch(local, roots, record) || len(calls) != 1 {
		t.Fatal("expected exactly one launch with an absolute data directory")
	}
	cmd := calls[0]
	profile := filepath.Join(local, "AmongTheCity", "Chrome")
	if cmd.Path != browser || cmd.Dir != filepath.Dir(browser) ||
		!slices.Contains(cmd.Args, "--user-data-dir="+profile) ||
		!slices.Contains(cmd.Args, "--force-high-performance-gpu") ||
		!slices.Contains(cmd.Args, "--app=https://amongthecity.pages.dev/?desktop=windows") {
		t.Fatal(cmd.Args)
	}
	if !launch(local, roots, func(c *exec.Cmd) error {
		if c.Path == browser {
			return errors.New("unavailable")
		}
		return record(c)
	}) || calls[1].Path != fallback {
		t.Fatal("Edge fallback failed")
	}
	edgeProfile := filepath.Join(local, "AmongTheCity", "Edge")
	file(t, filepath.Join(edgeProfile, "Local State"))
	if !launch(local, roots, record) || calls[2].Path != fallback ||
		!slices.Contains(calls[2].Args, "--user-data-dir="+edgeProfile) {
		t.Fatal("existing Edge player should keep their saves")
	}
}
