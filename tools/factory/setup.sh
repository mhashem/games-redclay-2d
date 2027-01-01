#!/bin/sh
# Makes a fresh machine ready to build and play the game. Safe to run again.
set -eu
cd "$(dirname "$0")/../.."
npm ci --silent
if ! rustup toolchain install >/dev/null 2>&1; then
  # Rust's own server is out of reach (a Claude cloud session). Use the Rust that is here, if it is the very version the game asks for,
  # and fetch the sources of its library from GitHub, from which tools/core.mjs builds the part for WebAssembly.
  want=$(sed -n 's/^channel = "\(.*\)"/\1/p' rust-toolchain.toml); export RUSTUP_TOOLCHAIN=stable
  have=$(rustc --version | cut -d' ' -f2)
  [ "$have" = "$want" ] || { echo "The game needs Rust $want, this machine has $have and cannot fetch another."; exit 1; }
  lib=$(rustc --print sysroot)/lib/rustlib/src/rust
  if [ ! -d "$lib/library/std" ]; then
    tmp=$(mktemp -d); git clone -q --depth 1 --filter=blob:none --sparse -b "$want" https://github.com/rust-lang/rust "$tmp" 2>/dev/null
    (cd "$tmp" && git sparse-checkout set library && git submodule update -q --init --depth 1 library/backtrace)
    mkdir -p "$lib"; cp -r "$tmp/library" "$tmp/Cargo.lock" "$lib/"; rm -rf "$tmp"
  fi
  echo 'Before every command that builds: export RUSTUP_TOOLCHAIN=stable'
fi
npm run core
npx playwright install chromium >/dev/null 2>&1 || echo 'No download of Chromium; the one on this machine is used if its version fits.'
echo 'Ready.'
