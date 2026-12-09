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

function renderCheck(prefix, item) {
  if (!item) return;
  $(`${prefix}Ip`).textContent = item.ip;
  $(`${prefix}Meta`).textContent = `${item.city}, ${item.country} · ${item.isp} · ${item.latencyMs}ms`;
}

function renderPeers(peers) {
  const list = $('peersList');
  list.innerHTML = '';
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
    modeTag.className = 'tag';
    modeTag.textContent = p.tunnelMode === 'split' ? 'SPLIT' : 'FULL';
    title.append(strong, modeTag);

    const pre = document.createElement('pre');
    pre.className = 'peer-conf';
    pre.textContent = p.config;

    const actions = document.createElement('div');
    actions.className = 'actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn';
    toggleBtn.textContent = p.tunnelMode === 'full' ? 'Switch to Split' : 'Switch to Full';
    toggleBtn.onclick = async () => {
      await api(`/api/peers/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tunnelMode: p.tunnelMode === 'full' ? 'split' : 'full' }),
      });
      await refresh();
    };

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn';
    dlBtn.textContent = 'Download .conf';
    dlBtn.onclick = () => {
      const blob = new Blob([p.config], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.conf`;
      a.click();
    };

    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.textContent = 'Remove';
    delBtn.onclick = async () => {
      await api(`/api/peers/${p.id}`, { method: 'DELETE' });
      await refresh();
    };

    actions.append(toggleBtn, dlBtn, delBtn);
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
  renderCheck('before', state.checks?.before);
  renderCheck('after', state.checks?.after);
  renderPeers(state.peers || []);
}

$('saveServerBtn').onclick = async () => {
  await api('/api/server', {
    method: 'POST',
    body: JSON.stringify({
      endpointIp: $('endpointIp').value,
      publicKey: $('serverPub').value,
      listenPort: Number($('listenPort').value),
    }),
  });
  await refresh();
};

$('addPeerBtn').onclick = async () => {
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
  await refresh();
};

$('checkBeforeBtn').onclick = async () => {
  $('beforeMeta').textContent = 'Checking…';
  await api('/api/netcheck?tag=before');
  await refresh();
};

$('checkAfterBtn').onclick = async () => {
  $('afterMeta').textContent = 'Checking…';
  await api('/api/netcheck?tag=after');
  await refresh();
};

$('deployBtn').onclick = async () => {
  $('deployStatus').textContent = 'Deploying Ubuntu 24.04 & opening UDP 51820…';
  try {
    const res = await api('/api/vultr/deploy', {
      method: 'POST',
      body: JSON.stringify({
        apiKey: $('vultrKey').value || undefined,
        region: $('region').value,
      }),
    });
    $('deployStatus').textContent = `Instance ${res.instance.id} deployed (${res.instance.region})`;
    await refresh();
  } catch (err) {
    $('deployStatus').textContent = err.message;
  }
};

refresh();
