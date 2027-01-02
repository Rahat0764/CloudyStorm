#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="/opt/cargo/bin:$HOME/.cargo/bin:$PATH"

echo "==> [1/3] Running Rust Engine Unit Tests..."
cargo test --manifest-path rust-engine/Cargo.toml

if [ "${SKIP_WASM:-0}" != "1" ]; then
  echo "==> [2/3] Building Optimized Rust WebAssembly (wasm32-unknown-unknown) Engine..."
  cargo build --manifest-path rust-engine/Cargo.toml --target wasm32-unknown-unknown --release
  mkdir -p src/wasm_pkg
  wasm-bindgen \
    rust-engine/target/wasm32-unknown-unknown/release/cloudystorm.wasm \
    --out-dir src/wasm_pkg \
    --target web \
    --no-typescript
  rm -f src/wasm_pkg/.gitignore
fi

if [ "${SKIP_ANDROID_NDK:-0}" != "1" ]; then
  NDK_DIR="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-}}"
  if [ -z "$NDK_DIR" ] && [ -d "/opt/android-sdk/ndk" ]; then
    NDK_DIR="$(ls -d /opt/android-sdk/ndk/* 2>/dev/null | sort -V | tail -n 1 || true)"
  fi
  if [ -z "$NDK_DIR" ] && [ -n "${ANDROID_HOME:-}" ] && [ -d "${ANDROID_HOME}/ndk" ]; then
    NDK_DIR="$(ls -d "${ANDROID_HOME}"/ndk/* 2>/dev/null | sort -V | tail -n 1 || true)"
  fi
  if [ -z "$NDK_DIR" ] && [ -n "${ANDROID_SDK_ROOT:-}" ] && [ -d "${ANDROID_SDK_ROOT}/ndk" ]; then
    NDK_DIR="$(ls -d "${ANDROID_SDK_ROOT}"/ndk/* 2>/dev/null | sort -V | tail -n 1 || true)"
  fi

  if [ -n "$NDK_DIR" ] && [ -d "$NDK_DIR" ]; then
    echo "==> [3/3] Building Native Android NDK ARM64, ARMv7 & x86_64 Rust Libraries ($NDK_DIR)..."
    LLVM_BIN="$NDK_DIR/toolchains/llvm/prebuilt/linux-x86_64/bin"
    export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$LLVM_BIN/aarch64-linux-android26-clang"
    export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER="$LLVM_BIN/armv7a-linux-androideabi26-clang"
    export CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER="$LLVM_BIN/x86_64-linux-android26-clang"
    export CC_aarch64_linux_android="$LLVM_BIN/aarch64-linux-android26-clang"
    export CC_armv7_linux_androideabi="$LLVM_BIN/armv7a-linux-androideabi26-clang"
    export CC_x86_64_linux_android="$LLVM_BIN/x86_64-linux-android26-clang"
    export AR_aarch64_linux_android="$LLVM_BIN/llvm-ar"
    export AR_armv7_linux_androideabi="$LLVM_BIN/llvm-ar"
    export AR_x86_64_linux_android="$LLVM_BIN/llvm-ar"

    cargo build --manifest-path rust-engine/Cargo.toml --target aarch64-linux-android --release
    cargo build --manifest-path rust-engine/Cargo.toml --target armv7-linux-androideabi --release
    cargo build --manifest-path rust-engine/Cargo.toml --target x86_64-linux-android --release

    mkdir -p android/app/src/main/jniLibs/arm64-v8a
    mkdir -p android/app/src/main/jniLibs/armeabi-v7a
    mkdir -p android/app/src/main/jniLibs/x86_64

    cp rust-engine/target/aarch64-linux-android/release/libcloudystorm.so android/app/src/main/jniLibs/arm64-v8a/libcloudystorm.so
    cp rust-engine/target/armv7-linux-androideabi/release/libcloudystorm.so android/app/src/main/jniLibs/armeabi-v7a/libcloudystorm.so
    cp rust-engine/target/x86_64-linux-android/release/libcloudystorm.so android/app/src/main/jniLibs/x86_64/libcloudystorm.so

    ls -lh android/app/src/main/jniLibs/*/libcloudystorm.so
  else
    echo "ERROR: Android NDK not found!" >&2
    exit 1
  fi
fi

ls -lh src/wasm_pkg/
echo "==> ALL RUST ENGINE BUILDS SUCCEEDED!"
