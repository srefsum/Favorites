'use strict';

const API_URL = 'cgi/api.cgi';

const state = {
  roots: [],
  selected: null,
  dirty: false,
  headTitle: 'Favorites',
};

const els = {
  treeRoot: document.getElementById('tree-root'),
  status: document.getElementById('status'),
  noSelection: document.getElementById('no-selection'),
  form: document.getElementById('detail-form'),
  fieldText: document.getElementById('field-text'),
  fieldUrl: document.getElementById('field-url'),
  fieldIcon: document.getElementById('field-icon'),
  fieldType: document.getElementById('field-type'),
  iconPreview: document.getElementById('icon-preview'),
  urlPreview: document.getElementById('url-preview'),
  urlLink: document.getElementById('url-link'),
  btnAddFolder: document.getElementById('btn-add-folder'),
  btnAddItem: document.getElementById('btn-add-item'),
  btnDelete: document.getElementById('btn-delete'),
  btnSave: document.getElementById('btn-save'),
  btnReload: document.getElementById('btn-reload'),
};

function setStatus(message, kind) {
  els.status.textContent = message || '';
  els.status.className = 'status' + (kind ? ' ' + kind : '');
}

let nextNodeId = 1;

function newNodeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'node-' + nextNodeId++ + '-' + Math.random().toString(36).slice(2, 9);
}

function createNode(attrs, children) {
  return {
    id: newNodeId(),
    text: attrs.text || 'Untitled',
    url: attrs.url || '',
    icon: attrs.icon || '',
    type: attrs.type || '',
    children: children || [],
    parent: null,
  };
}

function linkChildren(node) {
  for (const child of node.children) {
    child.parent = node;
    linkChildren(child);
  }
}

function parseOutlineElement(el) {
  const children = [];
  for (const child of el.children) {
    if (child.tagName === 'outline') {
      children.push(parseOutlineElement(child));
    }
  }
  const node = createNode({
    text: el.getAttribute('text') || 'Untitled',
    url: el.getAttribute('URL') || '',
    icon: el.getAttribute('icon') || '',
    type: el.getAttribute('type') || '',
  }, children);
  linkChildren(node);
  return node;
}

function parseOpmlDocument(doc) {
  const head = doc.querySelector('head');
  state.headTitle = head?.getAttribute('title') || 'Favorites';

  const body = doc.querySelector('body');
  if (!body) {
    throw new Error('OPML has no <body> element');
  }

  state.roots = [];
  for (const child of body.children) {
    if (child.tagName === 'outline') {
      const node = parseOutlineElement(child);
      state.roots.push(node);
    }
  }
}

function findParentList(node) {
  if (node.parent) {
    return node.parent.children;
  }
  return state.roots;
}

function getInsertParent() {
  if (!state.selected) {
    return null;
  }
  const isFolder = state.selected.children.length > 0 || !state.selected.url;
  return isFolder ? state.selected : state.selected.parent;
}

function selectNode(node) {
  state.selected = node;
  renderTree();
  renderDetailForm();
  els.btnDelete.disabled = !node;
}

function renderTree() {
  els.treeRoot.innerHTML = '';
  const ul = document.createElement('ul');
  ul.className = 'tree-node';
  for (const node of state.roots) {
    ul.appendChild(renderTreeItem(node));
  }
  els.treeRoot.appendChild(ul);
}

function renderTreeItem(node) {
  const li = document.createElement('li');

  const row = document.createElement('div');
  row.className = 'tree-item' + (state.selected === node ? ' selected' : '');
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    selectNode(node);
  });

  const img = document.createElement('img');
  img.className = 'tree-icon';
  img.alt = '';
  if (node.icon) {
    img.src = node.icon;
    img.onerror = () => img.classList.add('missing');
  } else {
    img.classList.add('missing');
  }

  const label = document.createElement('span');
  label.textContent = node.text;

  row.appendChild(img);
  row.appendChild(label);
  li.appendChild(row);

  if (node.children.length > 0) {
    const childUl = document.createElement('ul');
    childUl.className = 'tree-children';
    for (const child of node.children) {
      childUl.appendChild(renderTreeItem(child));
    }
    li.appendChild(childUl);
  }

  return li;
}

function renderDetailForm() {
  if (!state.selected) {
    els.noSelection.classList.remove('hidden');
    els.form.classList.add('hidden');
    return;
  }

  els.noSelection.classList.add('hidden');
  els.form.classList.remove('hidden');

  const node = state.selected;
  els.fieldText.value = node.text;
  els.fieldUrl.value = node.url;
  els.fieldIcon.value = node.icon;
  els.fieldType.value = node.type;

  updateIconPreview();
  updateUrlPreview();
}

function updateIconPreview() {
  const icon = els.fieldIcon.value.trim();
  if (icon) {
    els.iconPreview.src = icon;
    els.iconPreview.classList.remove('hidden');
    els.iconPreview.onerror = () => {
      els.iconPreview.removeAttribute('src');
    };
  } else {
    els.iconPreview.removeAttribute('src');
  }
}

function updateUrlPreview() {
  const url = els.fieldUrl.value.trim();
  if (url) {
    els.urlPreview.classList.remove('hidden');
    els.urlLink.href = url;
    els.urlLink.textContent = url;
  } else {
    els.urlPreview.classList.add('hidden');
    els.urlLink.removeAttribute('href');
    els.urlLink.textContent = 'Open URL';
  }
}

function applyFormToSelected() {
  if (!state.selected) {
    return;
  }
  const node = state.selected;
  const nextText = els.fieldText.value.trim() || 'Untitled';
  if (
    node.text !== nextText ||
    node.url !== els.fieldUrl.value.trim() ||
    node.icon !== els.fieldIcon.value.trim() ||
    node.type !== els.fieldType.value
  ) {
    node.text = nextText;
    node.url = els.fieldUrl.value.trim();
    node.icon = els.fieldIcon.value.trim();
    node.type = els.fieldType.value;
    state.dirty = true;
    renderTree();
  }
}

function removeNodeFromTree(node) {
  const list = findParentList(node);
  const index = list.indexOf(node);
  if (index >= 0) {
    list.splice(index, 1);
  }
}

function serializeOutline(node, indent) {
  const childIndent = indent + '  ';
  const attrs = [`text="${escapeXml(node.text)}"`];
  if (node.url) {
    attrs.push(`URL="${escapeXml(node.url)}"`);
  }
  if (node.icon) {
    attrs.push(`icon="${escapeXml(node.icon)}"`);
  }
  if (node.type) {
    attrs.push(`type="${escapeXml(node.type)}"`);
  }

  if (node.children.length === 0) {
    return `${indent}<outline ${attrs.join(' ')} />`;
  }

  const lines = [`${indent}<outline ${attrs.join(' ')}>`];
  for (const child of node.children) {
    lines.push(serializeOutline(child, childIndent));
  }
  lines.push(`${indent}</outline>`);
  return lines.join('\n');
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
}

function serializeOpml() {
  const lines = [
    '<opml version="1.0">',
    `  <head title="${escapeXml(state.headTitle)}">`,
    '    <expansionState></expansionState>',
    '  </head>',
    '  <body>',
  ];

  for (const node of state.roots) {
    lines.push(serializeOutline(node, '    '));
  }

  lines.push('  </body>', '</opml>');
  return lines.join('\n') + '\n';
}

async function loadDocument() {
  setStatus('Loading…', 'info');
  const response = await fetch(`${API_URL}?action=load`);
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const err = await response.json();
      detail = err.error || detail;
    } catch (_) {
      /* ignore */
    }
    throw new Error(detail);
  }

  const xml = await response.text();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Failed to parse OPML from server');
  }

  parseOpmlDocument(doc);
  state.selected = null;
  state.dirty = false;
  renderTree();
  renderDetailForm();
  els.btnDelete.disabled = true;
  setStatus('Loaded favorites.opml', 'success');
}

async function saveDocument() {
  applyFormToSelected();
  setStatus('Saving…', 'info');

  const body = serializeOpml();
  const response = await fetch(`${API_URL}?action=save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
    body,
  });

  let payload = {};
  try {
    payload = await response.json();
  } catch (_) {
    payload = {};
  }

  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || response.statusText || 'Save failed');
  }

  state.dirty = false;
  const backupMsg = payload.backup ? ` Backup: ${payload.backup}` : '';
  setStatus(`Saved favorites.opml.${backupMsg}`, 'success');
}

function addFolder() {
  applyFormToSelected();
  const parent = getInsertParent();
  const node = createNode({ text: 'New folder' });
  if (parent) {
    node.parent = parent;
    parent.children.push(node);
  } else {
    state.roots.push(node);
  }
  state.dirty = true;
  selectNode(node);
  els.fieldText.focus();
  els.fieldText.select();
}

function addItem() {
  applyFormToSelected();
  const parent = getInsertParent();
  const node = createNode({ text: 'New item', url: 'https://' });
  if (parent) {
    node.parent = parent;
    parent.children.push(node);
  } else {
    state.roots.push(node);
  }
  state.dirty = true;
  selectNode(node);
  els.fieldText.focus();
  els.fieldText.select();
}

function deleteSelected() {
  if (!state.selected) {
    return;
  }
  const label = state.selected.text || 'this item';
  if (!window.confirm(`Delete "${label}" and all nested items?`)) {
    return;
  }
  removeNodeFromTree(state.selected);
  state.selected = null;
  state.dirty = true;
  renderTree();
  renderDetailForm();
  els.btnDelete.disabled = true;
  setStatus('Node deleted (not saved yet)', 'info');
}

function bindEvents() {
  for (const input of [els.fieldText, els.fieldUrl, els.fieldIcon, els.fieldType]) {
    input.addEventListener('input', () => {
      applyFormToSelected();
      updateIconPreview();
      updateUrlPreview();
    });
    input.addEventListener('change', applyFormToSelected);
  }

  els.btnAddFolder.addEventListener('click', addFolder);
  els.btnAddItem.addEventListener('click', addItem);
  els.btnDelete.addEventListener('click', deleteSelected);

  els.btnSave.addEventListener('click', () => {
    saveDocument().catch((err) => setStatus(err.message, 'error'));
  });

  els.btnReload.addEventListener('click', () => {
    if (state.dirty && !window.confirm('Reload and discard unsaved changes?')) {
      return;
    }
    loadDocument().catch((err) => setStatus(err.message, 'error'));
  });

  window.addEventListener('beforeunload', (event) => {
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}

bindEvents();
loadDocument().catch((err) => setStatus(err.message, 'error'));
