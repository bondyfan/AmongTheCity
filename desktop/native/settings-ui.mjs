import {fillCampaigns} from '../../js/campaignmenu.js';

// Read the live panel built by initSettings. SDL activates the original DOM
// elements so presets, persistence and campaign actions keep their listeners.
const text = node => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const visible = node => !node.hidden && !node.classList.contains('hidden')
  && node.style.display !== 'none' && node.style.visibility !== 'hidden';

function fieldRow(control) {
  const option = control.closest('.atc-opt');
  const caption = option?.querySelector('.atc-opt-label');
  const output = caption?.querySelector('output');
  const label = text(output ? caption.firstChild : caption)
    || control.getAttribute('aria-label') || control.name;
  if (control.name === 'graphicsApi') {
    // The host checks the active device and API. Never expose the API picker.
    return {label, control:null, value:control.value === 'webgpu' ? 'WebGPU' : 'WebGPU není aktivní'};
  }
  let value;
  if (control.tagName === 'SELECT') value = text(control.options[control.selectedIndex]);
  else if (control.type === 'checkbox') value = control.checked ? 'Zapnuto' : 'Vypnuto';
  else if (control.tagName === 'BUTTON') value = text(control);
  else value = text(output) || control.value || control.placeholder;
  return {
    label:label || value,
    control:control.disabled ? null : control,
    value:label && label !== value ? value : '',
  };
}

function pageRows(parent, rows) {
  for (const node of parent.children) {
    if (!visible(node)) continue;
    if (node.matches('.atc-win-entry, .atc-win-download, .atc-install, a, #atc-api-info')) continue;
    if (node.matches('select, input, button')) {
      if (node.type !== 'hidden') rows.push(fieldRow(node));
    } else if (node.matches('h3')) {
      rows.push({label:text(node), control:null, value:'', section:true});
    } else if (node.matches('.atc-camp-card')) {
      const action = node.querySelector('button');
      if (action && visible(action)) rows.push(fieldRow(action));
      else rows.push({label:text(node.querySelector('.atc-opt-label')), control:null, value:''});
      for (const line of node.querySelectorAll('small')) {
        if (visible(line)) rows.push({label:text(line), control:null, value:''});
      }
    } else if (node.matches('p, time, .day-status, #atc-dev-pose')) {
      const label = text(node);
      if (label) rows.push({label, control:null, value:''});
    } else {
      pageRows(node, rows);
    }
  }
}

// The game replaces the F1 hints during races and when a weapon is drawn.
function helpRows(rows) {
  const hints = document.getElementById('controls-hint');
  if (!hints) return;
  const modes = {'on-foot':'Pěšky', 'at-wheel':'Za volantem', 'in-seat':'Spolujezdec'};
  const extra = [];
  for (const child of hints.childNodes) {
    const mode = modes[child.className];
    if (!mode) {
      extra.push(child.textContent);
      continue;
    }
    rows.push({label:'Ovládání · ' + mode, control:null, value:'', section:true});
    for (const label of text(child).split(/\s*·\s*/)) rows.push({label, control:null, value:''});
  }
  const lines = extra.join('').split('·').map(s => s.trim()).filter(Boolean);
  if (lines.length) rows.push({label:'Ovládání', control:null, value:'', section:true});
  for (const label of lines) rows.push({label, control:null, value:''});
}

export function settingsRows() {
  const panel = document.getElementById('atc-set');
  if (!panel) return [];
  const rows = [];
  // Clicking a real tab also refreshes Kampaně and starts/stops the Dev clock.
  for (const control of panel.querySelectorAll('.atc-set-tab')) {
    if (visible(control)) rows.push({label:text(control), control, value:control.classList.contains('on') ? '✓' : ''});
  }
  const fullscreen = panel.querySelector('.atc-set-head .atc-fullscreen');
  if (fullscreen && visible(fullscreen) && document.documentElement.requestFullscreen) {
    rows.push(fieldRow(fullscreen));
  }
  const menu = document.getElementById('atc-menu');
  const page = panel.querySelector('.atc-set-page.on');
  if (page && visible(page)) {
    // Native boot skips launch.js, which fills this tab before main.js loads.
    if (menu && page.dataset.tab === 'story' && !page.childElementCount) {
      fillCampaigns(page, {inGame:false}, {});
    }
    pageRows(page, rows);
    if (page.dataset.tab === 'game') helpRows(rows);
  }
  const close = panel.querySelector('.atc-set-close');
  if (close) rows.push({label:menu ? 'Zpět do menu' : 'Zpět do hry', control:close, value:'Esc'});
  return rows;
}
