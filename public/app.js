const $ = (id) => document.getElementById(id);

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function setStatus(id, msg, type = '') {
  const el = $(id);
  el.textContent = msg;
  el.className = `status-text${type ? ' ' + type : ''}`;
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

$('quickGuideBtn').addEventListener('click', () => switchTab('manual'));

function renderCheck(prefix, item) {
  if (!item) return;
  $(`${prefix}Ip`).textContent = item.ip;
  $(`${prefix}Meta`).textContent = `${item.city}, ${item.country} · ${item.isp} · ${item.latencyMs}ms`;
}

function updateProofState(checks) {
  const before = checks?.before;
  const after = checks?.after;
  const beforeBtn = $('checkBeforeBtn');
  const afterBtn = $('checkAfterBtn');
  const badge = $('proofBadge');
  const badgeText = $('proofBadgeText');
  const verdict = $('proofVerdict');
  const afterBox = $('afterBox');
  const afterLabel = $('afterLabel');

  afterBox.className = 'stat-box';
  verdict.className = 'verdict-banner';

  if (!before) {
    beforeBtn.className = 'btn primary';
    beforeBtn.textContent = '1. Check IP (VPN Off)';
    afterBtn.className = 'btn';
    afterBtn.textContent = '2. Check IP (VPN On)';
    badge.className = 'status-badge standby';
    badgeText.textContent = 'STEP 1: CHECK BASELINE';
    afterLabel.textContent = 'AFTER VPN (WAITING FOR TEST)';
    verdict.innerHTML = 'Start with <b>1. Check IP (VPN Off)</b> while WireGuard is turned off, then turn WireGuard <b>On</b> and click <b>2. Check IP (VPN On)</b>.';
    return;
  }

  beforeBtn.className = 'btn';
  beforeBtn.textContent = `✓ Baseline: ${before.ip} (Re-check Off)`;

  if (!after) {
    afterBtn.className = 'btn primary';
    afterBtn.textContent = '2. Check IP (VPN On)';
    badge.className = 'status-badge standby';
    badgeText.textContent = 'STEP 2: TURN VPN ON & TEST';
    afterLabel.textContent = 'AFTER VPN (READY TO TEST)';
    verdict.innerHTML = `Baseline IP saved (<code>${before.ip}</code>). Now switch WireGuard <b>On</b> on your device and click <b>2. Check IP (VPN On)</b>.`;
    return;
  }

  if (after.ip !== before.ip) {
    afterBtn.className = 'btn success';
    afterBtn.textContent = `✓ VPN Active: ${after.ip} (Re-test)`;
    badge.className = 'status-badge ready';
    badgeText.textContent = 'VPN ACTIVE · IP CHANGED';
    afterBox.className = 'stat-box ok';
    afterLabel.textContent = 'AFTER VPN (ACTIVE · PROTECTED)';
    verdict.className = 'verdict-banner ok';
    verdict.innerHTML = `<b>VPN is working!</b> Your public IP changed from <code>${before.ip}</code> (${before.country}) to <code>${after.ip}</code> (${after.country}).`;
  } else {
    afterBtn.className = 'btn warning';
    afterBtn.textContent = `⚠ Same IP (${after.ip}) — Retry`;
    badge.className = 'status-badge warn';
    badgeText.textContent = 'VPN OFF / NOT ROUTED';
    afterBox.className = 'stat-box warn';
    afterLabel.textContent = 'AFTER VPN (SAME IP — NOT ROUTED)';
    verdict.className = 'verdict-banner warn';
    verdict.innerHTML = `<b>VPN is NOT active yet:</b> both checks returned <code>${after.ip}</code>. Make sure your server is running and WireGuard is switched <b>On</b> in Full Tunnel mode, then retry.`;
  }
}

function updateSplitVisibility() {
  const isSplit = $('tunnelMode').value === 'split';
  $('splitCidrsWrap').classList.toggle('hidden', !isSplit);
}

function updateIpWarning(ip) {
  const needsIp = !ip || ip === 'YOUR_VULTR_IP';
  $('ipWarning').classList.toggle('hidden', !needsIp);
}

function updateLiveStage(state) {
  const ip = state.server?.endpointIp;
  const hasRealIp = Boolean(ip && ip !== 'YOUR_VULTR_IP');
  const port = state.server?.listenPort || 51820;
  const peers = state.peers || [];
  const hasSplit = peers.some((p) => p.tunnelMode === 'split');
  const after = state.checks?.after;
  const before = state.checks?.before;

  $('flowPort').textContent = String(port);
  $('nodeDevicesMeta').textContent = peers.length
    ? `${peers.length} device${peers.length > 1 ? 's' : ''} ready`
    : '0 devices added';

  $('nodeServerMeta').textContent = hasRealIp
    ? `${ip} · UDP ${port}`
    : 'Waiting for Server IP';

  if (after) {
    $('nodeExitMeta').textContent = `VPN IP: ${after.ip} (${after.country})`;
  } else if (before) {
    $('nodeExitMeta').textContent = `Direct IP: ${before.ip}`;
  } else {
    $('nodeExitMeta').textContent = 'Run IP check to verify';
  }

  $('flowModeChip').textContent = hasSplit ? 'Mode: Split Tunnel Active' : 'Mode: Full Tunnel';
  $('splitBypassBadge').classList.toggle('hidden', !hasSplit);

  const badge = $('globalBadge');
  const badgeText = $('globalBadgeText');
  if (hasRealIp && after && before && after.ip !== before.ip) {
    badge.className = 'status-badge ready';
    badgeText.textContent = `PROTECTED · ${after.ip}`;
    $('mascotText').textContent = `Awesome! Your traffic is encrypted through ${ip} and your public IP changed to ${after.ip}.`;
  } else if (hasRealIp && peers.length > 0) {
    badge.className = 'status-badge ready';
    badgeText.textContent = `READY · ${ip}:${port}`;
    $('mascotText').textContent = `Server ${ip} is ready with ${peers.length} device(s). Turn on WireGuard and check Live IP Proof!`;
  } else if (hasRealIp) {
    badge.className = 'status-badge ready';
    badgeText.textContent = `SERVER SET · ${ip}`;
    $('mascotText').textContent = `Nice! Server ${ip} is set. Go to "2. Devices & QR" to add your phone or laptop.`;
  } else {
    badge.className = 'status-badge standby';
    badgeText.textContent = 'STANDBY · NO SERVER IP';
    $('mascotText').textContent = 'Welcome! Deploy a Vultr server in Step 1, or enter your own server IP to start the tunnel.';
  }
}

function renderPeers(peers) {
  const list = $('peersList');
  list.innerHTML = '';

  if (!peers.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No devices added yet. Enter a name above (like "My iPhone") and click "+ Add Device" to generate a QR code.';
    list.append(empty);
    return;
  }

  for (const p of peers) {
    const card = document.createElement('div');
    card.className = 'peer-card';

    const qr = document.createElement('div');
    qr.className = 'qr-box';
    qr.innerHTML = p.qrSvg;

    const info = document.createElement('div');
    info.className = 'peer-info';

    const title = document.createElement('div');
    title.className = 'peer-title';
    const strong = document.createElement('strong');
    strong.textContent = `${p.name} (${p.address})`;
    const modeTag = document.createElement('span');
    modeTag.className = 'chip';
    modeTag.textContent = p.tunnelMode === 'split' ? 'SPLIT' : 'FULL';
    title.append(strong, modeTag);

    const pre = document.createElement('pre');
    pre.className = 'peer-conf';
    pre.textContent = p.config;

    const actions = document.createElement('div');
    actions.className = 'actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn small';
    toggleBtn.textContent = p.tunnelMode === 'full' ? 'Use Split Tunnel' : 'Use Full Tunnel';
    toggleBtn.onclick = async () => {
      await api(`/api/peers/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tunnelMode: p.tunnelMode === 'full' ? 'split' : 'full' }),
      });
      await refresh();
    };

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn small';
    copyBtn.textContent = 'Copy Config';
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(p.config);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy Config'; }, 1500);
    };

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn small';
    dlBtn.textContent = 'Download .conf';
    dlBtn.onclick = () => {
      const blob = new Blob([p.config], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.conf`;
      a.click();
    };

    const rotateBtn = document.createElement('button');
    rotateBtn.className = 'btn small';
    rotateBtn.textContent = 'Rotate Key';
    rotateBtn.onclick = async () => {
      await api(`/api/peers/${p.id}/rotate`, { method: 'POST' });
      setStatus('peerStatus', `Rotated keys for "${p.name}". Re-scan QR or re-download .conf.`, 'ok');
      await refresh();
    };

    const delBtn = document.createElement('button');
    delBtn.className = 'btn small danger';
    delBtn.textContent = 'Remove';
    delBtn.onclick = async () => {
      await api(`/api/peers/${p.id}`, { method: 'DELETE' });
      await refresh();
    };

    actions.append(toggleBtn, copyBtn, dlBtn, rotateBtn, delBtn);
    info.append(title, pre, actions);
    card.append(qr, info);
    list.append(card);
  }
}

async function refresh() {
  const state = await api('/api/state');
  $('endpointIp').value = state.server.endpointIp || '';
  $('serverPub').value = state.server.publicKey || '';
  $('listenPort').value = state.server.listenPort || 51820;
  updateIpWarning(state.server.endpointIp);
  renderCheck('before', state.checks?.before);
  renderCheck('after', state.checks?.after);
  updateProofState(state.checks);
  renderPeers(state.peers || []);
  updateLiveStage(state);
  if (state.serverConfigPreview) {
    $('serverWg0Preview').textContent = latestServerPrivateKey
      ? state.serverConfigPreview.replace('<SERVER_PRIVATE_KEY_ON_HOST>', latestServerPrivateKey)
      : state.serverConfigPreview;
    $('serverBootstrapBox').classList.remove('hidden');
  }
}

let latestServerPrivateKey = null;

$('tunnelMode').onchange = updateSplitVisibility;

$('detectIpBtn').onclick = async () => {
  setStatus('serverStatus', 'Detecting your public IP…');
  try {
    const res = await api('/api/netcheck');
    $('endpointIp').value = res.result.ip;
    setStatus('serverStatus', `Detected IP: ${res.result.ip} (${res.result.city}). Click "Save Server Info" to apply.`, 'ok');
  } catch (err) {
    setStatus('serverStatus', err.message, 'err');
  }
};

$('keygenBtn').onclick = async () => {
  setStatus('serverStatus', 'Generating Curve25519 WireGuard keypair…');
  try {
    const res = await api('/api/server/keygen', { method: 'POST' });
    latestServerPrivateKey = res.privateKey;
    $('serverPub').value = res.publicKey;
    $('serverWg0Preview').textContent = res.serverConfig;
    $('serverBootstrapBox').classList.remove('hidden');
    setStatus('serverStatus', 'New server keypair generated! Copy wg0.conf or 1-line setup below.', 'ok');
    await refresh();
  } catch (err) {
    setStatus('serverStatus', err.message, 'err');
  }
};

$('copyWg0Btn').onclick = async () => {
  const txt = $('serverWg0Preview').textContent;
  await navigator.clipboard.writeText(txt);
  $('copyWg0Btn').textContent = 'Copied!';
  setTimeout(() => { $('copyWg0Btn').textContent = 'Copy wg0.conf'; }, 1500);
};

$('downloadWg0Btn').onclick = () => {
  const txt = $('serverWg0Preview').textContent;
  const blob = new Blob([txt], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'wg0.conf';
  a.click();
};

$('copyOneLinerBtn').onclick = async () => {
  const wg0 = $('serverWg0Preview').textContent;
  const cmd = [
    'sudo apt-get update && sudo apt-get install -y wireguard iptables',
    'sudo sysctl -w net.ipv4.ip_forward=1',
    `cat <<'EOF' | sudo tee /etc/wireguard/wg0.conf > /dev/null\n${wg0}\nEOF`,
    'sudo chmod 600 /etc/wireguard/wg0.conf && sudo systemctl enable --now wg-quick@wg0',
  ].join(' && ');
  await navigator.clipboard.writeText(cmd);
  $('copyOneLinerBtn').textContent = 'Copied!';
  setTimeout(() => { $('copyOneLinerBtn').textContent = 'Copy 1-Line Linux Setup'; }, 1500);
};

$('saveServerBtn').onclick = async () => {
  try {
    await api('/api/server', {
      method: 'POST',
      body: JSON.stringify({
        endpointIp: $('endpointIp').value,
        publicKey: $('serverPub').value,
        listenPort: Number($('listenPort').value),
      }),
    });
    setStatus('serverStatus', 'Server info saved! Live diagram & QR codes updated.', 'ok');
    await refresh();
  } catch (err) {
    setStatus('serverStatus', err.message, 'err');
  }
};

$('addPeerBtn').onclick = async () => {
  try {
    const splitRaw = $('splitCidrs').value.trim();
    await api('/api/peers', {
      method: 'POST',
      body: JSON.stringify({
        name: $('peerName').value || undefined,
        tunnelMode: $('tunnelMode').value,
        splitCidrs: splitRaw ? splitRaw.split(',').map(s => s.trim()) : undefined,
      }),
    });
    $('peerName').value = '';
    setStatus('peerStatus', 'Device added! Scan the QR code with the WireGuard app.', 'ok');
    await refresh();
  } catch (err) {
    setStatus('peerStatus', err.message, 'err');
  }
};

$('checkBeforeBtn').onclick = async () => {
  const btn = $('checkBeforeBtn');
  btn.disabled = true;
  btn.textContent = 'Checking VPN Off IP…';
  $('beforeMeta').textContent = 'Checking your current IP…';
  try {
    await api('/api/netcheck?tag=before');
    await refresh();
  } finally {
    btn.disabled = false;
  }
};

$('checkAfterBtn').onclick = async () => {
  const btn = $('checkAfterBtn');
  btn.disabled = true;
  btn.textContent = 'Checking VPN On IP…';
  $('afterMeta').textContent = 'Checking your VPN IP…';
  try {
    await api('/api/netcheck?tag=after');
    await refresh();
  } finally {
    btn.disabled = false;
  }
};

$('resetChecksBtn').onclick = async () => {
  await api('/api/netcheck', { method: 'DELETE' });
  $('beforeIp').textContent = '—';
  $('beforeMeta').textContent = 'Turn VPN off, then click "1. Check IP (VPN Off)"';
  $('afterIp').textContent = '—';
  $('afterMeta').textContent = 'Turn VPN on, then click "2. Check IP (VPN On)"';
  await refresh();
};

$('deployBtn').onclick = async () => {
  setStatus('deployStatus', 'Creating Ubuntu 24.04 server & opening UDP 51820…');
  try {
    const res = await api('/api/vultr/deploy', {
      method: 'POST',
      body: JSON.stringify({
        apiKey: $('vultrKey').value || undefined,
        region: $('region').value,
      }),
    });
    setStatus('deployStatus', `Server ${res.instance.id} created in ${res.instance.region}!`, 'ok');
    await refresh();
  } catch (err) {
    setStatus('deployStatus', err.message, 'err');
  }
};

updateSplitVisibility();
refresh();
