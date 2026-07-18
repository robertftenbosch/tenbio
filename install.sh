#!/usr/bin/env bash
# Tenbio installer.
#
# One-shot setup for a fresh checkout. It does what `start.sh` deliberately
# does not: verify the host has everything the stack needs, figure out
# whether this machine can run the GPU services, and pre-build the docker
# images so the first `./start.sh up` is fast instead of a surprise.
#
# It is safe to re-run — every step is idempotent and nothing is deleted.
#
# Usage:
#   ./install.sh              auto-detect GPU, build the right images
#   ./install.sh --cpu        CPU-only setup (frontend + api)
#   ./install.sh --gpu        force full GPU setup (all services)
#   ./install.sh --no-build   only run the preflight checks, build nothing
#   ./install.sh --yes        non-interactive; assume "yes" to prompts
#   ./install.sh --help       this message

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="$SCRIPT_DIR/pathwaysfinder"
COMPOSE_FILE="$COMPOSE_DIR/docker-compose.yml"

# Recommended free disk (KB) for images + model caches (~10 GB).
MIN_DISK_KB=$((10 * 1024 * 1024))

# Which docker services need a GPU vs. run anywhere.
CPU_SERVICES=(api frontend)
GPU_SERVICES=(protenix esm llm ollama)

# --- options -----------------------------------------------------------
ASSUME_YES=0
DO_BUILD=1
FORCE_MODE=""   # "", "cpu", or "gpu"

# --- output helpers ----------------------------------------------------
bold()   { printf '\033[1m%s\033[0m\n' "$*"; }
green()  { printf '\033[32m%s\033[0m\n' "$*"; }
yellow() { printf '\033[33m%s\033[0m\n' "$*"; }
red()    { printf '\033[31m%s\033[0m\n' "$*" >&2; }
ok()     { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn()   { printf '  \033[33m!\033[0m %s\n' "$*"; }
fail()   { printf '  \033[31m✗\033[0m %s\n' "$*" >&2; }
step()   { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }

die() { red "error: $*"; exit 1; }

confirm() {
    # confirm "question" -> 0 if yes. Honors --yes.
    local prompt="$1"
    if [[ "$ASSUME_YES" -eq 1 ]]; then return 0; fi
    local reply
    read -r -p "$prompt [y/N] " reply || true
    [[ "$reply" =~ ^[Yy]$ ]]
}

usage() {
    # Print the leading comment block (everything up to the first blank line),
    # stripping the leading "# ".
    sed -n '2,/^$/p' "${BASH_SOURCE[0]}" | sed '/^[^#]/d; s/^#\s\?//'
}

# --- argument parsing --------------------------------------------------
while [[ $# -gt 0 ]]; do
    case "$1" in
        -y|--yes)       ASSUME_YES=1 ;;
        --no-build)     DO_BUILD=0 ;;
        --cpu)          FORCE_MODE="cpu" ;;
        --gpu)          FORCE_MODE="gpu" ;;
        -h|--help)      usage; exit 0 ;;
        *)              die "unknown option: $1 (see --help)" ;;
    esac
    shift
done

# --- compose command detection -----------------------------------------
detect_compose() {
    if docker compose version >/dev/null 2>&1; then
        COMPOSE=(docker compose)
    elif command -v docker-compose >/dev/null 2>&1; then
        COMPOSE=(docker-compose)
    else
        return 1
    fi
}

# =======================================================================
bold "Tenbio installer"
echo "Repo:    $SCRIPT_DIR"
echo "Compose: $COMPOSE_FILE"

# --- 1. required host tooling ------------------------------------------
step "Checking required tools"

MISSING=0
for tool in docker git curl; do
    if command -v "$tool" >/dev/null 2>&1; then
        ok "$tool  ($("$tool" --version 2>/dev/null | head -n1))"
    else
        fail "$tool is not installed"
        MISSING=1
    fi
done

if ! detect_compose; then
    fail "docker compose (v2 plugin) or docker-compose (v1) is required"
    MISSING=1
else
    ok "compose  (${COMPOSE[*]} $("${COMPOSE[@]}" version --short 2>/dev/null || echo))"
fi

if [[ "$MISSING" -eq 1 ]]; then
    echo
    die "install the tools above and re-run. Docker: https://docs.docker.com/engine/install/"
fi

# --- 2. docker daemon reachable ----------------------------------------
step "Checking docker daemon"

if docker info >/dev/null 2>&1; then
    ok "docker daemon is reachable"
else
    fail "cannot talk to the docker daemon"
    if docker info 2>&1 | grep -qi "permission denied"; then
        echo
        yellow "You are not in the 'docker' group. Fix with:"
        echo "    sudo usermod -aG docker \"\$USER\"   # then log out/in (or: newgrp docker)"
    else
        echo
        yellow "Is the daemon running?  sudo systemctl start docker"
    fi
    exit 1
fi

# --- 3. GPU capability -------------------------------------------------
step "Detecting GPU support"

gpu_available() {
    command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1
}
nvidia_runtime_available() {
    # Toolkit installed and wired into docker?
    command -v nvidia-ctk >/dev/null 2>&1 && return 0
    docker info 2>/dev/null | grep -qiE 'Runtimes:.*nvidia|nvidia' && return 0
    return 1
}

MODE="cpu"
if gpu_available; then
    GPU_NAME=$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -n1)
    ok "NVIDIA GPU detected: ${GPU_NAME:-unknown}"
    if nvidia_runtime_available; then
        ok "NVIDIA Container Toolkit is present"
        MODE="gpu"
    else
        warn "GPU found but the NVIDIA Container Toolkit is not wired into docker."
        warn "GPU services (AI Designer, structure prediction) will not start."
        warn "Install: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html"
    fi
else
    warn "No NVIDIA GPU detected — CPU-only mode."
    warn "Parts Library, Search, Pathway Designer, Codon Optimizer, exports work."
    warn "AI Designer and Structure Predictor need a GPU and will return 503."
fi

# Honor explicit overrides.
if [[ -n "$FORCE_MODE" ]]; then
    if [[ "$FORCE_MODE" == "gpu" && "$MODE" != "gpu" ]]; then
        warn "--gpu forced, but no usable GPU runtime was detected. Continuing anyway."
    fi
    MODE="$FORCE_MODE"
fi
bold "Setup mode: ${MODE^^}"

# --- 4. disk space -----------------------------------------------------
step "Checking disk space"

AVAIL_KB=$(df -Pk "$COMPOSE_DIR" 2>/dev/null | awk 'NR==2 {print $4}')
if [[ -n "${AVAIL_KB:-}" ]]; then
    AVAIL_GB=$(( AVAIL_KB / 1024 / 1024 ))
    if [[ "$AVAIL_KB" -ge "$MIN_DISK_KB" ]]; then
        ok "${AVAIL_GB} GB free (recommended: 10 GB)"
    else
        warn "${AVAIL_GB} GB free — images + the ~5 GB Gemma model may not fit."
    fi
else
    warn "could not determine free disk space; skipping check"
fi

# --- 5. compose file ---------------------------------------------------
step "Checking project layout"
[[ -f "$COMPOSE_FILE" ]] && ok "docker-compose.yml found" \
    || die "docker-compose.yml missing at $COMPOSE_FILE — is this a full checkout?"

# --- 6. build images ---------------------------------------------------
if [[ "$DO_BUILD" -eq 0 ]]; then
    step "Skipping image build (--no-build)"
else
    if [[ "$MODE" == "gpu" ]]; then
        BUILD_SERVICES=("${CPU_SERVICES[@]}" "${GPU_SERVICES[@]}")
        step "Building all service images (GPU mode)"
        yellow "The GPU images (protenix, esm) are large CUDA builds — this can take a while."
    else
        BUILD_SERVICES=("${CPU_SERVICES[@]}")
        step "Building CPU service images (frontend + api)"
    fi

    if confirm "Build images now?"; then
        ( cd "$COMPOSE_DIR" && "${COMPOSE[@]}" build "${BUILD_SERVICES[@]}" )
        # ollama runs from a published image; pull it up front in GPU mode.
        if [[ "$MODE" == "gpu" ]]; then
            bold "Pulling ollama base image…"
            docker pull ollama/ollama:latest || warn "ollama image pull failed; it will pull on first 'up'."
        fi
        ok "images built"
    else
        warn "skipped build; images will build on first './start.sh up'."
    fi
fi

# --- 7. done -----------------------------------------------------------
step "Done"
green "Tenbio is ready to start."
echo
if [[ "$MODE" == "gpu" ]]; then
    bold "  ./start.sh up -d      # start the full stack in the background"
    echo "  (first launch pulls the Gemma model ~5 GB into the ollama-models volume)"
else
    bold "  ./start.sh up-cpu      # start frontend + api (no GPU)"
fi
echo "  ./start.sh status     # health-check every service"
echo "  ./start.sh down       # stop everything"
echo
echo "Then open http://localhost:3000"
