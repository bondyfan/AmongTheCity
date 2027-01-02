import { saveThreeRevision, threeRevision } from './three-version.js';

// Keep an unconfirmed selection out of the live settings and preset saves.
export function threeControls(el) {
  const row = el('label', 'atc-opt atc-three-row', '<span class="atc-opt-label">Verze Three.js</span>');
  const select = el('select');
  select.name = 'threeRevision';
  for (const [value, label] of [['160', 'r160 (výchozí)'], ['188', 'r188 (experimentální)']]) {
    const option = el('option', '', label);
    option.value = value;
    select.appendChild(option);
  }
  row.appendChild(select);
  const note = el('p', 'atc-set-scale');
  note.id = 'atc-three-info';
  note.setAttribute('role', 'status');
  select.setAttribute('aria-describedby', note.id);
  const apply = el('button', 'atc-set-act');
  apply.id = 'atc-three-reload';
  apply.type = 'button';
  apply.setAttribute('aria-describedby', note.id);
  function update() {
    apply.hidden = select.value === threeRevision;
    apply.textContent = 'Přepnout na r' + select.value + ' a načíst hru znovu';
    note.textContent = apply.hidden
      ? 'Aktuální verze je r' + threeRevision + '. Změna vyžaduje nové načtení hry.'
      : 'Zatím používáš r' + threeRevision + '. Po potvrzení se hra načte znovu. Neuložený postup se může ztratit.';
  }
  function reset() {
    select.value = threeRevision;
    update();
  }
  select.addEventListener('change', update);
  apply.addEventListener('click', () => {
    if (select.value === threeRevision) return;
    if (!saveThreeRevision(select.value)) {
      note.textContent = 'Volbu se nepodařilo uložit. Povol ukládání dat pro tento web a zkus to znovu.';
      return;
    }
    location.reload();
  });
  reset();
  return { row, note, apply, reset };
}
