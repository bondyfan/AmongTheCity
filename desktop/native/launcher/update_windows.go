package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

var version string
var progress atomic.Int64

type release struct {
	Build int    `json:"build"`
	Tag   string `json:"tag"`
	Hash  string `json:"sha256"`
	Bytes int64  `json:"bytes"`
}

func (r release) newer(current int) bool {
	return current > 0 && r.Build > current && r.Bytes > 1024 && r.Bytes < 64*1024*1024 &&
		regexp.MustCompile("^native-test-[0-9]{8}-r[0-9]+$").MatchString(r.Tag) &&
		regexp.MustCompile("^[a-f0-9]{64}$").MatchString(r.Hash)
}
func update(log io.Writer) string {
	build, _ := strconv.Atoi(version)
	client := http.Client{Timeout: 1800 * time.Millisecond, CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Get("https://amongthecity.pages.dev/windows-release.json")
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	var r release
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 2048)).Decode(&r) != nil || !r.newer(build) {
		return ""
	}
	fmt.Fprintln(log, "Update available", r.Tag)
	if dialog("Je dostupná nová verze Among The City.\n\nStáhnout aktualizaci a spustit instalaci?\nUložené hry a nastavení zůstanou v počítači.", 0x24) != 6 {
		return ""
	}
	setup, err := download(r)
	if err != nil {
		fmt.Fprintln(log, "Update unavailable")
		dialog("Aktualizaci se nepodařilo stáhnout nebo ověřit. Spustím dosavadní verzi.", 0x30)
		progress.Store(0)
		return ""
	}
	return setup
}
func download(r release) (string, error) {
	client := http.Client{Timeout: 90 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		host := req.URL.Hostname()
		if len(via) > 4 || req.URL.Scheme != "https" || !(host == "github.com" || strings.HasSuffix(host, ".githubusercontent.com")) {
			return http.ErrUseLastResponse
		}
		return nil
	}}
	res, err := client.Get("https://github.com/bondyfan/AmongTheCity/releases/download/" + r.Tag + "/AmongTheCity-Native.exe")
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("download failed")
	}
	temp, err := os.MkdirTemp("", "atc-update-")
	if err != nil {
		return "", err
	}
	name := filepath.Join(temp, "AmongTheCity-Native.exe")
	success := false
	defer func() {
		if !success {
			os.RemoveAll(temp)
		}
	}()
	f, err := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return "", err
	}
	hash := sha256.New()
	written, err := io.Copy(io.MultiWriter(f, hash, meter{r.Bytes}), io.LimitReader(res.Body, r.Bytes+1))
	end := f.Close()
	if err != nil || end != nil || written != r.Bytes || fmt.Sprintf("%x", hash.Sum(nil)) != r.Hash {
		return "", fmt.Errorf("verification failed")
	}
	success = true
	return name, nil
}

type meter struct{ total int64 }

func (m meter) Write(p []byte) (int, error) {
	progress.Add(int64(len(p)) * 100000 / m.total)
	return len(p), nil
}
