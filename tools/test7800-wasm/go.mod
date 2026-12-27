module vcsgm/test7800-wasm

go 1.27.0

require github.com/jetsetilly/test7800 v0.0.0-00010101000000-000000000000

// The replace target only existed on the machine that made vendor/ (a clone of test7800, see README.md). Builds use -mod=vendor
// and never read it; only a new `go mod vendor` (to take a test7800 update) needs it there.
replace github.com/jetsetilly/test7800 => C:/tmp/test7800-src
