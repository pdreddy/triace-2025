# Makes sure `node` is 24.12 or newer (below 25), setting it up when it is not. Sourced by the run, check, ship and refresh
# scripts:  . scripts/ensure-node.sh
# It only changes PATH for the script that sourced it: it installs nothing outside nvm or Homebrew and never needs sudo.
# Order: the Node you already have, then nvm, then Homebrew (node@24). If none works it says what to install.
node_ok() { local v; v=$(node --version 2>/dev/null) || return 1; [[ $v =~ ^v24\.([0-9]+)\. ]] && (( BASH_REMATCH[1] >= 12 )); }

if ! node_ok; then
  echo "Node $(node --version 2>/dev/null || echo 'is missing') will not work: this app needs Node 24.12 or newer (below 25). Setting it up…"
  NVM_SH="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  if [ -s "$NVM_SH" ]; then
    echo "  using nvm"
    . "$NVM_SH" >/dev/null 2>&1
    nvm install 24 >/dev/null 2>&1; nvm use 24 >/dev/null 2>&1
    node_ok || { nvm install 24.12.0 >/dev/null 2>&1; nvm use 24.12.0 >/dev/null 2>&1; }
  fi
  if ! node_ok && command -v brew >/dev/null 2>&1; then
    echo "  using Homebrew (node@24); the first time this downloads a few minutes"
    brew install node@24 >/dev/null 2>&1 || true
    brew upgrade node@24 >/dev/null 2>&1 || true
    NODE24="$(brew --prefix node@24 2>/dev/null)"
    [ -d "$NODE24/bin" ] && export PATH="$NODE24/bin:$PATH"
    hash -r 2>/dev/null
  fi
  if ! node_ok; then
    echo "Could not set up Node automatically (you have $(node --version 2>/dev/null || echo 'none'))."
    echo "Install the Node 24 (LTS) installer from https://nodejs.org, open a NEW terminal, and run this again."
    return 1 2>/dev/null || exit 1
  fi
  echo "Using Node $(node --version) for this run."
fi
