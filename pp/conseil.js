'use strict';

// Mode conseil de classe (prof principal) : un trombinoscope avec, pour chaque élève, uniquement ce qui sert au conseil :
// moyenne générale et de la classe, bilan, points forts et à travailler, appréciation générale, mentions, et une case « validé ».
const PPConseil = (() => {
  const MODE_KEY = 'mon-carnet-eps-mode-conseil';
  const previousTerm = term => String(Number(term) - 1);
  const ppStore = (group, term) => group.ppBulletins?.[term] || {};

  const isOn = () => { try { return sessionStorage.getItem(MODE_KEY) === '1'; } catch { return false; } };
  const setOn = on => { try { on ? sessionStorage.setItem(MODE_KEY, '1') : sessionStorage.removeItem(MODE_KEY); } catch {} };

  function info(group, term, student) {
    const bulletin = ppStore(group, term)[student.id] || null;
    const entry = bulletinEntry(group, term, student.id);
    if (!bulletin) return {entry, bulletin: null};
    const result = PPAnalyse.analyse(bulletin, ppStore(group, previousTerm(term))[student.id] || null);
    const ia = bulletin.ia || null;
    return {entry, bulletin, result,
      forts: ia?.points_forts || result.forts, faibles: ia?.points_faibles || result.faibles};
  }

  // Modifie la fiche de l'élève (appréciation, mentions, validation, note libre) sans quitter le mode conseil.
  function saveEntry(group, term, studentId, change) {
    const termEntries = {...group.bulletins?.[term]};
    const entry = {...bulletinEntry(group, term, studentId)};
    change(entry);
    if (!entry.validated) delete entry.validated;
    if (entry.eps || entry.conseil || entry.memo || entry.mentions.length || entry.validated) termEntries[studentId] = entry;
    else delete termEntries[studentId];
    return carnetCommit(group, 'bulletins', {...group.bulletins, [term]: termEntries}, term);
  }
  // Remarque générale de la classe (introduction du conseil) : group.conseilClasse[trimestre] = {synthese, memo, presented}.
  const classEntry = (group, term) => ({synthese: '', memo: '', presented: false, ...(group.conseilClasse?.[term] || {})});
  function saveClass(group, term, change) {
    const entry = classEntry(group, term);
    change(entry);
    const all = {...(group.conseilClasse || {})};
    if (entry.synthese || entry.memo || entry.presented) all[term] = {synthese: entry.synthese, memo: entry.memo, ...(entry.presented ? {presented: true} : {})};
    else delete all[term];
    return carnetCommit(group, 'conseilClasse', all, term);
  }

  const setValidated = (group, term, studentId, value) => saveEntry(group, term, studentId, entry => { entry.validated = value; });

  // Appui long (≈ 0,6 s) sur un élément ; un appui court ne déclenche rien.
  function onLongPress(element, action) {
    let timer;
    let start;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    element.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      start = [event.clientX, event.clientY];
      cancel();
      timer = setTimeout(() => { cancel(); if (navigator.vibrate) navigator.vibrate(15); action(); }, 600);
    });
    element.addEventListener('pointermove', event => {
      if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel();
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(type => element.addEventListener(type, cancel));
    element.addEventListener('contextmenu', event => event.preventDefault());
  }

  const mentionsText = entry => BULLETIN_MENTIONS.filter(([key]) => entry.mentions.includes(key)).map(([, label]) => label).join(' · ');
  const list = items => items?.length ? `<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : '<p class="muted">—</p>';

  // Dernière case du trombinoscope : le bilan des mentions données au conseil.
  function statsCard(group, term, students) {
    const counts = {};
    let none = 0;
    let validated = 0;
    for (const student of students) {
      const entry = bulletinEntry(group, term, student.id);
      if (entry.validated) validated++;
      const codes = mentionCodes(entry.mentions);
      if (!codes.length) none++;
      codes.forEach(({key}) => { counts[key] = (counts[key] || 0) + 1; });
    }
    const rows = BULLETIN_MENTIONS.filter(mention => mentionOffered(mention) || counts[mention[0]])
      .map(([key, label, code]) => `<li><span class="conseil-code tone-${MENTION_TONE[key]}">${code}</span><span>${esc(label)}</span><strong>${counts[key] || 0}</strong></li>`).join('');
    return `<li class="conseil-stats-cell"><div class="conseil-stats" aria-label="Bilan des mentions">
      <h3>Bilan du conseil</h3>
      <ul>${rows}<li><span class="conseil-code tone-grey">–</span><span>Sans mention</span><strong>${none}</strong></li></ul>
      <p class="muted">${validated} / ${students.length} validé${validated > 1 ? 's' : ''}</p></div></li>`;
  }

  function render(panel, group, term, students, onExit) {
    const locked = carnetTermLocked(group, term);
    const done = students.filter(student => bulletinEntry(group, term, student.id).validated).length;
    panel.innerHTML = `<section class="card conseil">
      <div class="conseil-head">
        <div><h2>Conseil de classe · trimestre ${esc(term)}</h2>
          <p class="muted"><strong>${done} / ${students.length}</strong> élève${students.length > 1 ? 's' : ''} validé${done > 1 ? 's' : ''}</p></div>
        <button type="button" id="conseilExit" class="conseil-quit">✕ Quitter le mode conseil</button>
      </div>
      <div class="conseil-progress" aria-hidden="true"><span style="width:${students.length ? Math.round(done / students.length * 100) : 0}%"></span></div>
      <ul class="conseil-grid">
      <li><button type="button" class="conseil-card conseil-card-class${classEntry(group, term).presented ? ' is-valid' : ''}" id="conseilClassCard">
        <span class="conseil-class-icon" aria-hidden="true">Classe</span>
        <strong>Remarque générale</strong>
        <span class="conseil-mini">Introduction du conseil</span>
        ${classEntry(group, term).presented ? '<span class="conseil-check" aria-label="Présentée">✓</span>' : ''}
      </button></li>${students.map((student, i) => {
        const {entry, result} = info(group, term, student);
        return `<li><button type="button" class="conseil-card${entry.validated ? ' is-valid' : ''}" data-conseil="${i}">
          <span class="conseil-photo" data-photo="${i}"></span>
          <strong>${esc(student.name)}</strong>
          <span class="conseil-mini">${result ? `${PPAnalyse.format(result.average)} · ${PPAnalyse.LEVELS[result.level]}` : '<span class="muted">pas de bulletin</span>'}</span>
          ${entry.validated ? '<span class="conseil-check" aria-label="Validé">✓</span>' : ''}
          ${entry.mentions.length ? `<span class="conseil-codes">${codesHtml(entry)}</span>` : ''}
        </button></li>`;
      }).join('')}${statsCard(group, term, students)}</ul>
      ${locked ? '<p class="muted">Trimestre verrouillé : lecture seule.</p>' : ''}
    </section>`;
    panel.querySelectorAll('[data-photo]').forEach(slot => slot.replaceWith(RosterPortraits.photo(students[Number(slot.dataset.photo)].portrait)));
    panel.querySelector('#conseilExit').onclick = () => { setOn(false); onExit(); };
    panel.querySelectorAll('[data-conseil]').forEach(card => card.onclick = () => fiche(panel, group, term, students, Number(card.dataset.conseil), onExit));
    panel.querySelector('#conseilClassCard').onclick = () => classFiche(panel, group, term, students, onExit);
    window.scrollTo({top: panel.getBoundingClientRect().top + window.scrollY - 12});
  }

  const MENTION_TONE = {felicitations: 'gold', encouragements: 'green', travail: 'orange', conduite: 'red', 'travail-conduite': 'red', 'mise-en-garde': 'orange'};
  const codesHtml = entry => mentionCodes(entry.mentions).map(({key, code}) => `<span class="conseil-code tone-${MENTION_TONE[key]}" title="${esc(BULLETIN_MENTIONS.find(([k]) => k === key)[1])}">${code}</span>`).join('');
  const LEVEL_TONE = {excellent: 'green', tresbon: 'green', satisfaisant: 'blue', mitige: 'orange', fragile: 'red'};

  // Fiche « Remarque générale » : la présentation de la classe, lue avant de passer aux élèves un par un.
  function classFiche(panel, group, term, students, onExit) {
    const locked = carnetTermLocked(group, term);
    const entry = classEntry(group, term);
    const results = students.map(student => info(group, term, student).result).filter(Boolean);
    const averages = results.map(result => result.average).filter(value => value !== null);
    const mean = averages.length ? Math.round(averages.reduce((a, b) => a + b, 0) / averages.length * 100) / 100 : null;
    const done = students.filter(student => bulletinEntry(group, term, student.id).validated).length;
    const first = students[0];
    panel.innerHTML = `<section class="card conseil-fiche${entry.presented ? ' is-valid' : ''}">
      <div class="conseil-head">
        <button type="button" id="conseilBack">← Trombinoscope</button>
        <span class="muted">Introduction</span>
        <button type="button" id="conseilQuit" class="conseil-quit">✕ Quitter le mode conseil</button>
      </div>
      <div class="cbox cbox-identity">
        <span class="conseil-class-icon big" aria-hidden="true">Classe</span>
        <div><h2>Remarque générale</h2><span class="cbadge tone-blue">Trimestre ${esc(term)}</span>
          ${entry.presented ? '<span class="cbadge tone-valid">✓ Présentée</span>' : ''}</div>
      </div>
      <div class="conseil-figures">
        <div class="cbox cbox-figure tone-blue"><span>Élèves</span><strong>${students.length}</strong></div>
        <div class="cbox cbox-figure tone-blue"><span>Moyenne des élèves</span><strong>${mean === null ? '—' : PPAnalyse.format(mean)}</strong></div>
        <div class="cbox cbox-figure tone-blue"><span>Bulletins importés</span><strong>${results.length} / ${students.length}</strong></div>
      </div>
      <label class="cbox cbox-text conseil-synthese"><h3>Présentation de la classe</h3>
        <textarea id="conseilSynthese" rows="8" maxlength="4000" placeholder="La synthèse lue en introduction du conseil…" ${locked ? 'disabled' : ''}>${esc(entry.synthese)}</textarea></label>
      <div class="conseil-bottom">
        <label class="conseil-validate"><input type="checkbox" id="conseilPresented" ${entry.presented ? 'checked' : ''} ${locked ? 'disabled' : ''}> Présentée au conseil</label>
        <label class="conseil-note"><span>Mémo pour le conseil</span><textarea id="conseilClassMemo" rows="3" maxlength="6000" placeholder="Points à aborder pour toute la classe…" ${locked ? 'disabled' : ''}>${esc(entry.memo)}</textarea></label>
      </div>
      <p class="muted">${done} / ${students.length} élève${students.length > 1 ? 's' : ''} validé${done > 1 ? 's' : ''}.</p>
      <div class="conseil-actions">
        ${first ? `<button type="button" class="primary" id="conseilNext">${esc(first.name)} →</button>` : ''}
      </div>
      <p class="muted" id="conseilStatus" role="status"></p>
    </section>`;
    panel.querySelector('#conseilBack').onclick = () => render(panel, group, term, students, onExit);
    panel.querySelector('#conseilQuit').onclick = () => { setOn(false); onExit(); };
    const status = text => { panel.querySelector('#conseilStatus').textContent = text; };
    if (!locked) {
      [['#conseilSynthese', 'synthese', 4000], ['#conseilClassMemo', 'memo', 6000]].forEach(([selector, key, max]) => {
        const area = panel.querySelector(selector);
        let timer;
        const save = () => { clearTimeout(timer); if (!saveClass(group, term, item => { item[key] = area.value.slice(0, max); })) status('Enregistrement impossible.'); };
        area.oninput = () => { clearTimeout(timer); timer = setTimeout(save, 500); };
        area.onblur = save;
      });
      panel.querySelector('#conseilPresented').onchange = event => {
        if (!saveClass(group, term, item => { item.presented = event.target.checked; })) { event.target.checked = !event.target.checked; return status('Enregistrement impossible.'); }
        panel.querySelector('.conseil-fiche').classList.toggle('is-valid', event.target.checked);
        const badge = panel.querySelector('.cbox-identity .tone-valid');
        if (event.target.checked && !badge) panel.querySelector('.cbox-identity div').insertAdjacentHTML('beforeend', '<span class="cbadge tone-valid">✓ Présentée</span>');
        if (!event.target.checked && badge) badge.remove();
      };
    }
    const next = panel.querySelector('#conseilNext');
    if (next) next.onclick = () => {
      if (!locked) saveClass(group, term, item => { item.synthese = panel.querySelector('#conseilSynthese').value.slice(0, 4000); item.memo = panel.querySelector('#conseilClassMemo').value.slice(0, 6000); });
      fiche(panel, group, term, students, 0, onExit);
    };
    window.scrollTo({top: panel.getBoundingClientRect().top + window.scrollY - 12});
  }

  function fiche(panel, group, term, students, index, onExit) {
    const student = students[index];
    const next = students[index + 1];
    const locked = carnetTermLocked(group, term);
    const {entry, result, forts, faibles} = info(group, term, student);
    const gap = result && result.average !== null && result.classAverage !== null ? Math.round((result.average - result.classAverage) * 100) / 100 : null;
    const mentions = BULLETIN_MENTIONS.filter(([key]) => entry.mentions.includes(key));
    panel.innerHTML = `<section class="card conseil-fiche${entry.validated ? ' is-valid' : ''}">
      <div class="conseil-head">
        <button type="button" id="conseilBack">← Trombinoscope</button>
        <span class="muted">${index + 1} sur ${students.length}</span>
        <button type="button" id="conseilQuit" class="conseil-quit">✕ Quitter le mode conseil</button>
      </div>
      <div class="cbox cbox-identity">
        <span id="conseilPhoto"></span>
        <div><h2>${esc(student.name)}</h2>
          ${result ? `<span class="cbadge tone-${LEVEL_TONE[result.level] || 'blue'}">Bilan · ${PPAnalyse.LEVELS[result.level]}</span>` : '<span class="cbadge tone-grey">Pas de bulletin importé</span>'}
          ${entry.validated ? '<span class="cbadge tone-valid">✓ Validé</span>' : ''}</div>
      </div>
      ${result ? `<div class="conseil-figures">
          <div class="cbox cbox-figure tone-${gap === null ? 'blue' : gap >= 0 ? 'green' : 'orange'}"><span>Moyenne générale</span><strong>${PPAnalyse.format(result.average)}</strong></div>
          <div class="cbox cbox-figure tone-grey"><span>Moyenne de la classe</span><strong>${PPAnalyse.format(result.classAverage)}</strong></div>
          <div class="cbox cbox-figure tone-${gap === null ? 'grey' : gap >= 0 ? 'green' : 'orange'}"><span>Écart à la classe</span><strong>${gap === null ? '–' : (gap > 0 ? '+' : '') + PPAnalyse.format(gap)}</strong></div>
        </div>
        <div class="conseil-points">
          <div class="cbox cbox-list tone-green"><h3>Points forts</h3>${list(forts)}</div>
          <div class="cbox cbox-list tone-orange"><h3>Points à travailler</h3>${list(faibles)}</div>
        </div>` : ''}
      <div class="cbox cbox-text tone-blue" id="conseilRemarkBox"><h3>Appréciation générale <small class="muted">· appui long pour modifier</small></h3>
        <p class="conseil-text">${entry.conseil ? esc(entry.conseil) : '<span class="muted">Aucune appréciation saisie.</span>'}</p></div>
      <div class="cbox cbox-mention"><h3>Mention <small class="muted">· appui long sur une mention pour la retirer</small></h3>
        <div class="conseil-mentions">${mentions.map(([key, label]) => `<span class="cbadge big tone-${MENTION_TONE[key]}" data-mention="${key}">${esc(label)}</span>`).join(' ') || '<span class="muted">Aucune mention.</span>'}
          ${!locked && BULLETIN_MENTIONS.some(mention => mentionOffered(mention) && !entry.mentions.includes(mention[0])) ? '<button type="button" class="conseil-add" id="conseilAddMention">+ Ajouter</button>' : ''}</div>
        <div class="conseil-choices" id="conseilMentionChoices" hidden>${BULLETIN_MENTIONS.filter(mention => mentionOffered(mention) && !entry.mentions.includes(mention[0])).map(([key, label]) => `<button type="button" class="cbadge big tone-${MENTION_TONE[key]}" data-add-mention="${key}">${esc(label)}</button>`).join('')}</div></div>
      <div class="conseil-bottom">
        <label class="conseil-validate"><input type="checkbox" id="conseilValid" ${entry.validated ? 'checked' : ''} ${locked ? 'disabled' : ''}> Validé au conseil</label>
        <label class="conseil-note"><span>Mémo pour le conseil</span><textarea id="conseilNote" rows="3" maxlength="6000" placeholder="À retenir pour cet élève…" ${locked ? 'disabled' : ''}>${esc(entry.memo || '')}</textarea></label>
      </div>
      <div class="conseil-actions">
        <button type="button" id="conseilCopy" ${entry.conseil ? '' : 'disabled'}>Copier l’appréciation</button>
        ${next ? `<button type="button" class="primary" id="conseilNext">${esc(next.name)} →</button>` : '<button type="button" class="primary" id="conseilEnd">Fin de la liste · trombinoscope</button>'}
      </div>
      <p class="muted" id="conseilStatus" role="status"></p>
    </section>`;
    panel.querySelector('#conseilPhoto').replaceWith(RosterPortraits.photo(student.portrait));
    panel.querySelector('#conseilBack').onclick = () => render(panel, group, term, students, onExit);
    panel.querySelector('#conseilQuit').onclick = () => { setOn(false); onExit(student.id); };
    const status = text => { panel.querySelector('#conseilStatus').textContent = text; };
    const reload = () => fiche(panel, group, term, students, index, onExit);
    if (!locked) {
      // Appréciation générale : appui long pour la modifier sur place.
      const box = panel.querySelector('#conseilRemarkBox');
      onLongPress(box, () => {
        if (box.querySelector('textarea')) return;
        box.innerHTML = `<h3>Appréciation générale</h3><textarea class="conseil-edit" rows="4" maxlength="1500">${esc(entry.conseil)}</textarea>
          <div class="row"><button type="button" class="primary" data-save>Enregistrer</button><button type="button" data-cancel>Annuler</button></div>`;
        const area = box.querySelector('textarea');
        area.focus();
        box.querySelector('[data-cancel]').onclick = reload;
        box.querySelector('[data-save]').onclick = () => {
          if (!saveEntry(group, term, student.id, item => { item.conseil = area.value.trim().slice(0, 1500); })) return status('Enregistrement impossible.');
          reload();
        };
      });
      // Mentions : appui long pour retirer, « + Ajouter » pour en mettre une.
      panel.querySelectorAll('[data-mention]').forEach(badge => onLongPress(badge, () => {
        const label = badge.textContent;
        if (!confirm(`Retirer la mention « ${label} » ?`)) return;
        if (!saveEntry(group, term, student.id, item => { item.mentions = item.mentions.filter(key => key !== badge.dataset.mention); })) return status('Enregistrement impossible.');
        reload();
      }));
      const add = panel.querySelector('#conseilAddMention');
      if (add) add.onclick = () => { const box = panel.querySelector('#conseilMentionChoices'); box.hidden = !box.hidden; };
      panel.querySelectorAll('[data-add-mention]').forEach(button => button.onclick = () => {
        if (!saveEntry(group, term, student.id, item => { item.mentions = BULLETIN_MENTIONS.map(([key]) => key).filter(key => item.mentions.includes(key) || key === button.dataset.addMention); })) return status('Enregistrement impossible.');
        reload();
      });
      // Note libre du conseil : enregistrée en tapant.
      let noteTimer;
      const note = panel.querySelector('#conseilNote');
      const saveNote = () => { clearTimeout(noteTimer); saveEntry(group, term, student.id, item => { item.memo = note.value.slice(0, 6000); }); };
      note.oninput = () => { clearTimeout(noteTimer); noteTimer = setTimeout(saveNote, 500); };
      note.onblur = saveNote;
    }
    panel.querySelector('#conseilValid').onchange = event => {
      if (!setValidated(group, term, student.id, event.target.checked)) {
        event.target.checked = !event.target.checked;
        panel.querySelector('#conseilStatus').textContent = 'Enregistrement impossible.';
        return;
      }
      panel.querySelector('.conseil-fiche').classList.toggle('is-valid', event.target.checked);
      const badge = panel.querySelector('.cbox-identity .tone-valid');
      if (event.target.checked && !badge) panel.querySelector('.cbox-identity div').insertAdjacentHTML('beforeend', '<span class="cbadge tone-valid">✓ Validé</span>');
      if (!event.target.checked && badge) badge.remove();
    };
    panel.querySelector('#conseilCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(bulletinEntry(group, term, student.id).conseil);
        status('Appréciation copiée.');
      } catch {
        status('Copie impossible sur cet appareil.');
      }
    };
    const go = () => next ? fiche(panel, group, term, students, index + 1, onExit) : render(panel, group, term, students, onExit);
    (panel.querySelector('#conseilNext') || panel.querySelector('#conseilEnd')).onclick = go;
    window.scrollTo({top: panel.getBoundingClientRect().top + window.scrollY - 12});
  }

  return {render, isOn, setOn};
})();
