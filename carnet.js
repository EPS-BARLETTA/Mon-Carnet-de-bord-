'use strict';

function carnetDay() {
  const parts = new Intl.DateTimeFormat('fr-FR', {year: 'numeric', month: '2-digit', day: '2-digit'})
    .formatToParts(new Date());
  const fields = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function carnetDate(value) {
  return new Date(value + 'T12:00:00').toLocaleDateString('fr-FR');
}

function carnetTermLocked(group, term) {
  return Boolean(group.termLocks?.[term]);
}

function carnetCommit(group, key, value, term) {
  if (term && carnetTermLocked(group, term)) return false;
  const previous = group[key];
  group[key] = value;
  if (save()) return true;
  group[key] = previous;
  return false;
}

function bindCarnetTermLocks(group) {
  const dialog = $('carnetTermDialog');
  const code = $('carnetTermCode');
  const read = $('carnetTermRead');
  const message = $('carnetTermError');
  let target;

  function open(link) {
    if (dialog.open || !link.isConnected) return;
    const term = link.dataset.term;
    const locked = carnetTermLocked(group, term);
    target = {term, href: link.getAttribute('href'), locked};
    $('carnetTermTitle').textContent = (locked ? 'Déverrouiller' : 'Verrouiller') + ' le trimestre ' + term;
    $('carnetTermDescription').textContent = locked
      ? 'Saisis le code pour réactiver les modifications.'
      : 'L’appel, les bulletins et les notes resteront consultables en lecture seule.';
    $('carnetTermCodeLabel').hidden = read.hidden = !locked;
    code.required = locked;
    code.value = '';
    message.textContent = '';
    $('carnetTermSubmit').textContent = locked ? 'Déverrouiller' : 'Verrouiller';
    dialog.showModal();
    if (locked) code.focus();
  }

  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (target.locked && code.value.trim() !== '46') {
      message.textContent = 'Code incorrect.';
      code.select();
      return;
    }
    const locks = {...group.termLocks};
    if (target.locked) delete locks[target.term];
    else locks[target.term] = {exemptions: group.exemptions || {}};
    if (!carnetCommit(group, 'termLocks', locks)) return;
    dialog.close();
    if (target.locked && location.hash !== target.href) location.hash = target.href;
    else render();
    notify(target.locked ? 'Trimestre déverrouillé.' : 'Trimestre verrouillé.');
  };
  $('carnetTermCancel').onclick = () => dialog.close();
  read.onclick = () => {
    dialog.close();
    location.hash = target.href;
  };
  code.oninput = () => { message.textContent = ''; };

  for (const link of document.querySelectorAll('[data-term]')) {
    let timer;
    let start;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    link.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || carnetTermLocked(group, link.dataset.term)) return;
      cancel();
      start = [event.clientX, event.clientY];
      timer = setTimeout(() => { cancel(); open(link); }, 650);
    });
    link.addEventListener('pointermove', event => {
      if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel();
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) link.addEventListener(type, cancel);
    link.addEventListener('contextmenu', event => {
      event.preventDefault();
      cancel();
      open(link);
    });
    link.addEventListener('click', event => {
      if (dialog.open || carnetTermLocked(group, link.dataset.term)) {
        event.preventDefault();
        open(link);
      }
    });
  }
}

function renderCarnet(group, tab, term) {
  const root = classRoute(group);
  const students = [...group.students].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const locked = carnetTermLocked(group, term);
  content.innerHTML = `<section class="route carnet personalized-class" style="${appearanceStyle(group.color)}">
    <a class="back-link" href="#classes">← Mes classes</a>
    <header class="carnet-head photo-banner">
      ${bannerPhoto(group.banner)}
      <h1>${esc(group.name)}</h1>
      <a href="${root}/eleves">Modifier la classe et le trombinoscope</a>
    </header>
    <nav class="carnet-tabs" aria-label="Trimestre" ${tab === 'trombinoscope' ? 'hidden' : ''}>${['1', '2', '3'].map(number => {
      const isLocked = carnetTermLocked(group, number);
      return `<a href="${root}/${tab}/${number}" data-term="${number}" title="${isLocked ? 'Cliquer pour déverrouiller' : 'Appui long pour verrouiller'}"
        ${term === number ? 'aria-current="page"' : ''}>Trimestre ${number}${isLocked ? ' <span aria-hidden="true">🔒</span><span class="term-lock-label">Verrouillé</span>' : ''}</a>`;
    }).join('')}</nav>
    <nav class="carnet-tabs carnet-sections" aria-label="Carnet">
      <a href="${root}/appel/${term}" ${tab === 'appel' ? 'aria-current="page"' : ''}>Appel</a>
      <a href="${root}/notes/${term}" ${tab === 'notes' ? 'aria-current="page"' : ''}>Évaluations</a>
      <a href="${root}/bulletins/${term}" ${tab === 'bulletins' ? 'aria-current="page"' : ''}>Bulletins</a>
      <a href="${root}/trombinoscope/${term}" ${tab === 'trombinoscope' ? 'aria-current="page"' : ''}>Trombinoscope</a>
      <a href="${root}/tableau-blanc/${term}">Tableau blanc</a>
      ${group.principal === true ? `<a class="pp-tab" href="${root}/conseil/${term}" ${tab === 'conseil' ? 'aria-current="page"' : ''}><span aria-hidden="true">★</span> Prof principal</a>` : ''}
    </nav>
    ${locked && tab !== 'trombinoscope' ? '<p class="carnet-term-notice">Trimestre verrouillé · Lecture seule</p>' : ''}
    <div id="carnetContent"></div>
    <dialog id="carnetStudentDialog" class="student-profile" aria-labelledby="carnetStudentTitle">
      <header class="student-profile-head">
        <div id="carnetStudentIdentity"></div>
        <form method="dialog"><button autofocus>Fermer la fiche</button></form>
      </header>
      <div class="sp-terms" role="group" aria-label="Trimestre">
        <button type="button" data-sp-term="1">Trimestre 1</button>
        <button type="button" data-sp-term="2">Trimestre 2</button>
        <button type="button" data-sp-term="3">Trimestre 3</button>
      </div>
      <div id="carnetStudentDetails"></div>
    </dialog>
    <dialog id="carnetTermDialog" aria-labelledby="carnetTermTitle">
      <h2 id="carnetTermTitle"></h2>
      <p id="carnetTermDescription"></p>
      <form>
        <label id="carnetTermCodeLabel" hidden>Code <input id="carnetTermCode" type="password" inputmode="numeric" autocomplete="off" maxlength="2"></label>
        <p id="carnetTermError" class="term-lock-error" role="alert"></p>
        <div class="actions">
          <button id="carnetTermCancel" type="button" autofocus>Annuler</button>
          <button id="carnetTermRead" type="button" hidden>Consulter</button>
          <button id="carnetTermSubmit" class="primary" type="submit"></button>
        </div>
      </form>
    </dialog>
  </section>`;
  bindCarnetTermLocks(group);
  if (tab === 'notes') renderCarnetEvaluations(group, term, students);
  else if (tab === 'bulletins' || tab === 'conseil') renderBulletins(group, term, students, tab === 'conseil');
  else if (tab === 'trombinoscope') renderClassTrombinoscope(group, term, students);
  else renderCarnetAttendance(group, term, students);
}

function carnetPortraitTrigger(student, photo) {
  if (photo.tagName !== 'IMG') return photo;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'carnet-portrait-trigger';
  button.setAttribute('aria-label', 'Agrandir le portrait de ' + student.name);
  button.setAttribute('aria-haspopup', 'dialog');
  button.title = 'Double-clique ou touche deux fois pour agrandir';
  button.append(photo);

  function showPortrait() {
    let dialog = $('carnetPortraitDialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'carnetPortraitDialog';
      dialog.className = 'board-portrait-dialog';
      dialog.setAttribute('aria-labelledby', 'carnetPortraitName');
      dialog.innerHTML = `<h2 id="carnetPortraitName"></h2>
        <img alt="">
        <form method="dialog"><button autofocus>Fermer le portrait</button></form>`;
      $('carnetContent').append(dialog);
    }
    if (dialog.open) return;
    $('carnetPortraitName').textContent = student.name;
    dialog.querySelector('img').src = photo.src;
    dialog.showModal();
  }

  let lastTap;
  button.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    if (lastTap !== undefined && event.timeStamp - lastTap <= 400) {
      lastTap = undefined;
      showPortrait();
    } else {
      lastTap = event.timeStamp;
    }
  });
  button.addEventListener('dblclick', showPortrait);
  button.addEventListener('click', event => {
    if (event.detail === 0) showPortrait();
  });
  return button;
}

function carnetStudentName(group, term, student) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'student-profile-link';
  button.textContent = student.name;
  button.setAttribute('aria-label', `Ouvrir la fiche de ${student.name}`);
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => showCarnetStudent(group, term, student);
  return button;
}

function carnetStudentExemptions(group, term, studentId) {
  const exemptions = carnetTermLocked(group, term) ? group.termLocks[term].exemptions : group.exemptions;
  return Array.isArray(exemptions?.[studentId]) ? exemptions[studentId] : [];
}

// Activité enseignée : enregistrée sur chaque séance d'appel (day.activity).
// Pour une nouvelle date, on reprend l'activité de la dernière séance précédente.
function carnetAllDays(group) {
  const days = [];
  for (const [term, byDate] of Object.entries(group.attendance || {})) {
    for (const [date, day] of Object.entries(byDate || {})) days.push({term, date, day});
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function carnetActivityBefore(group, date) {
  const previous = carnetAllDays(group).filter(item => item.date < date && item.day?.activity);
  return previous.at(-1)?.day.activity || '';
}

function carnetActivityNames() {
  const names = new Set();
  for (const group of typeof classes !== 'undefined' && Array.isArray(classes) ? classes : []) {
    for (const {day} of carnetAllDays(group)) if (day?.activity) names.add(day.activity);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'fr'));
}

function carnetActivitySummary(group, studentId) {
  const byActivity = new Map();
  for (const {term, date, day} of carnetAllDays(group)) {
    const name = day?.activity;
    if (!name) continue;
    if (!byActivity.has(name)) byActivity.set(name, {name, first: date, last: date, sessions: 0, present: 0, absent: 0, forgot: 0, exempt: 0});
    const item = byActivity.get(name);
    item.last = date;
    item.sessions++;
    const state = day.entries?.[studentId] || {};
    if (state.absent) { item.absent++; continue; }
    item.present++;
    if (state.forgot) item.forgot++;
    const long = carnetStudentExemptions(group, term, studentId).some(period => period.start <= date && period.end >= date);
    if (state.excused || long) item.exempt++;
  }
  return [...byActivity.values()];
}

function carnetNumber(value) {
  return new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2}).format(value);
}

function carnetAverage(evaluations, studentId) {
  let weighted = 0;
  let weights = 0;
  for (const evaluation of evaluations) {
    const score = evaluation.scores[studentId];
    if (!Number.isFinite(score)) continue;
    weighted += (score / evaluation.maximum) * 20 * evaluation.weight;
    weights += evaluation.weight;
  }
  return weights ? carnetNumber(weighted / weights) : '—';
}

function carnetStudentDetails(group, term, studentId) {
  const periods = carnetStudentExemptions(group, term, studentId);
  const calls = Object.entries(group.attendance?.[term] || {})
    .sort(([a], [b]) => b.localeCompare(a));
  const counts = {absences: 0, forgot: 0, exempt: 0};
  const history = [];
  for (const [date, day] of calls) {
    const state = day.entries?.[studentId] || {};
    const labels = [];
    if (state.absent) {
      counts.absences++;
      labels.push('Absent');
    } else {
      if (state.forgot) {
        counts.forgot++;
        labels.push('Oubli de tenue');
      }
      const long = periods.some(period => period.start <= date && period.end >= date);
      if (state.excused || long) counts.exempt++;
      if (state.excused) labels.push(state.minutes ? `Dispense de séance (${state.minutes} min)` : 'Dispense de séance');
      if (long) labels.push('Dispense longue durée');
    }
    if (labels.length) history.push(`<li><strong>${esc(carnetDate(date))}</strong><span>${esc(labels.join(' · '))}</span></li>`);
  }

  const evaluations = group.evaluations?.[term] || [];
  const appreciation = bulletinEntry(group, term, studentId);
  const notes = ClasseurNotes.student(group, term, studentId);
  const tags = notes.tags.map(tag => ClasseurNotes.TAGS[tag]).filter(Boolean);
  const mean = notes.retained;
  const toneOf = value => value === null || value === undefined ? 'grey' : value >= 16 ? 'green' : value >= 12 ? 'blue' : value >= 10 ? 'orange' : 'red';
  const kind = text => /Absent/.test(text) ? 'red' : /Oubli/.test(text) ? 'orange' : 'blue';
  const activities = carnetActivitySummary(group, studentId);
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const activityBox = activities.length ? `<div class="cbox cbox-list tone-grey">
      <h3>Par activité <small class="muted">· toute l’année</small></h3>
      <ul class="sp-history sp-activities">${activities.map(item => `<li>
        <span><strong>${esc(item.name)}</strong><small class="muted">${plural(item.sessions, 'séance')} · du ${esc(carnetDate(item.first))} au ${esc(carnetDate(item.last))}</small></span>
        <span class="sp-activity-badges"><span class="cbadge tone-green">${plural(item.present, 'présence')}</span>${item.absent ? `<span class="cbadge tone-red">${plural(item.absent, 'absence')}</span>` : ''}${item.forgot ? `<span class="cbadge tone-orange">${plural(item.forgot, 'oubli')}</span>` : ''}${item.exempt ? `<span class="cbadge tone-blue">${plural(item.exempt, 'dispense')}</span>` : ''}</span>
      </li>`).join('')}</ul>
    </div>` : '';
  const tile = (label, value, tone) => `<div class="cbox cbox-figure tone-${tone}"><span>${label}</span><strong>${value}</strong></div>`;
  return `<div class="sp-figures">
      ${tile('Moyenne du trimestre', mean === null ? '–' : ClasseurNotes.format(mean), toneOf(mean))}
      ${tile('Absences', counts.absences, counts.absences ? 'red' : 'grey')}
      ${tile('Oublis de tenue', counts.forgot, counts.forgot ? 'orange' : 'grey')}
      ${tile('Séances dispensées', counts.exempt, counts.exempt ? 'blue' : 'grey')}
    </div>
    ${notes.overridden ? `<p class="muted sp-note">Moyenne retenue ; calculée : ${ClasseurNotes.format(notes.computed)}</p>` : ''}

    <div class="cbox cbox-list tone-grey">
      <h3>Suivi de l’appel <small class="muted">· ${calls.length} appel${calls.length > 1 ? 's' : ''} saisi${calls.length > 1 ? 's' : ''}</small></h3>
      ${history.length ? `<ul class="sp-history">${history.map(item => {
        const [, date, label] = item.match(/<strong>(.*?)<\/strong><span>(.*?)<\/span>/) || [];
        return `<li><span class="sp-date">${date}</span><span class="cbadge tone-${kind(label)}">${label}</span></li>`;
      }).join('')}</ul>` : '<p class="muted">Aucune absence, dispense de séance ni tenue oubliée ce trimestre.</p>'}
      ${periods.length ? `<h4>Dispenses longue durée</h4><ul class="sp-history">${[...periods].sort((a, b) => b.start.localeCompare(a.start)).map(period =>
        `<li><span class="sp-date">Du ${esc(carnetDate(period.start))} au ${esc(carnetDate(period.end))}</span><span class="cbadge tone-blue">Dispense longue</span></li>`).join('')}</ul>` : ''}
    </div>

    ${activityBox}

    <div class="cbox cbox-list tone-green">
      <h3>Évaluations du trimestre</h3>
      ${notes.rows.length ? `<ul class="sp-evals">${notes.rows.map(row => {
        const off = row.coef <= 0;
        const value = row.statusLabel ? esc(row.statusLabel) : row.note !== null ? `${ClasseurNotes.format(row.note)}<small> / 20</small>` : row.missing ? `${row.missing} compétence${row.missing > 1 ? 's' : ''} à évaluer` : 'Non évalué';
        return `<li${off ? ' class="bulletin-off"' : ''}><span><strong>${esc(row.name)}</strong>
            ${off ? `<small class="muted">${row.formative && !row.kept ? 'formative, ' : ''}non comptée</small>` : row.coef !== 1 ? `<small class="muted">coef. ${carnetNumber(row.coef)}</small>` : ''}
            ${row.comment ? `<small class="muted sp-comment">${esc(row.comment)}</small>` : ''}</span>
          <span class="sp-pill tone-${row.note !== null && !row.statusLabel ? toneOf(row.note) : 'grey'}">${value}</span></li>`;
      }).join('')}</ul>
      ${tags.length ? `<p class="muted">${esc(tags.join(' · '))}</p>` : ''}` : '<p class="muted">Aucune évaluation pour ce trimestre.</p>'}
      ${evaluations.length ? `<h4>Anciennes notes du carnet</h4><ul class="sp-evals">${evaluations.map(item => {
        const score = item.scores[studentId];
        return `<li><span><strong>${esc(item.name)}</strong> <small class="muted">coef. ${carnetNumber(item.weight)}</small></span>
          <span class="sp-pill tone-grey">${Number.isFinite(score) ? `${carnetNumber(score)} / ${carnetNumber(item.maximum)}` : 'Non renseignée'}</span></li>`;
      }).join('')}</ul><p class="muted">Moyenne / 20 · ${carnetAverage(evaluations, studentId)}</p>` : ''}
    </div>

    <div class="cbox cbox-text tone-blue"><h3>Appréciation EPS</h3>
      <p class="student-profile-text">${appreciation.eps ? esc(appreciation.eps) : '<span class="muted">Aucune appréciation saisie.</span>'}</p></div>
    ${group.principal === true ? `<div class="cbox cbox-text tone-gold"><h3>Conseil de classe</h3>
      <p class="student-profile-text">${appreciation.conseil ? esc(appreciation.conseil) : '<span class="muted">Aucune appréciation saisie.</span>'}</p></div>` : ''}`;
}

function showCarnetStudent(group, term, student) {
  const dialog = $('carnetStudentDialog');
  const picker = document.querySelector('#carnetStudentDialog .sp-terms');
  const heading = document.createElement('h2');
  heading.id = 'carnetStudentTitle';
  heading.textContent = student.name;
  $('carnetStudentIdentity').replaceChildren(RosterPortraits.photo(student.portrait), heading);
  const show = value => {
    picker.querySelectorAll('[data-sp-term]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.spTerm === String(value))));
    $('carnetStudentDetails').innerHTML = carnetStudentDetails(group, String(value), student.id);
  };
  picker.querySelectorAll('[data-sp-term]').forEach(button => { button.onclick = () => show(button.dataset.spTerm); });
  show(term);
  dialog.showModal();
  dialog.scrollTop = 0;
}

function renderClassTrombinoscope(group, term, students) {
  const panel = $('carnetContent');
  panel.innerHTML = `<section class="carnet-panel">
    <h2>Trombinoscope</h2>
    ${students.length ? '<ul id="classPortraits" class="class-portraits"></ul>' : '<p>Aucun élève dans cette classe.</p>'}
  </section>`;
  if (!students.length) return;
  $('classPortraits').append(...students.map(student => {
    const item = document.createElement('li');
    const portrait = RosterPortraits.photo(student.portrait);
    if (portrait.tagName === 'IMG') portrait.loading = 'lazy';
    else portrait.textContent = student.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toLocaleUpperCase('fr');
    item.append(carnetPortraitTrigger(student, portrait), carnetStudentName(group, term, student));
    return item;
  }));
}

function renderCarnetAttendance(group, term, students) {
  const locked = carnetTermLocked(group, term);
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('carnetContent').innerHTML = `<div class="carnet-panel">
    <div class="carnet-controls">
      <label for="attendanceDate">Date de la séance <input id="attendanceDate" type="date" required></label>
      <label for="attendanceActivity">Activité enseignée <input id="attendanceActivity" list="attendanceActivities" maxlength="40" autocomplete="off" placeholder="ex. Demi-fond"></label>
      <datalist id="attendanceActivities"></datalist>
      <label for="attendanceHistory">Séances enregistrées <select id="attendanceHistory"></select></label>
    </div>
    <div id="attendanceSummary" class="attendance-summary" role="status"></div>
    <div class="carnet-table-wrap"><table class="carnet-table"><thead><tr>
      <th scope="col">Élève</th><th scope="col">Présence et observations</th>
    </tr></thead><tbody id="attendanceRows"></tbody></table></div>
    <div class="carnet-footer">
      <button id="finishAttendance" class="primary" type="button">Enregistrer l’appel</button>
      <p id="attendanceMessage" role="status"></p>
    </div>
    <section id="attendanceHandoff" class="attendance-handoff" aria-labelledby="attendanceAbsentTitle" hidden>
      <h2 id="attendanceAbsentTitle" tabindex="-1"></h2>
      <ul id="attendanceAbsentNames"></ul>
      <div class="carnet-footer">
        ${appleMobile ? '<a class="action tool-blue" href="shortcuts://run-shortcut?name=Ouvrir%20PRONOTE">Ouvrir PRONOTE</a>' : ''}
        <a class="action" href="https://gvs.vauban.lu/login" target="_blank" rel="noopener noreferrer">Connexion Vauban pour PRONOTE</a>
      </div>
      ${appleMobile ? `<details class="muted">
        <summary>Configurer le raccourci PRONOTE</summary>
        <p>Dans l’app Raccourcis, crée un raccourci nommé « Ouvrir PRONOTE » avec l’action « Ouvrir l’app ». Choisis PRONOTE ou Safari si ton onglet PRONOTE y est déjà ouvert.</p>
      </details>` : ''}
    </section>
  </div>
  <dialog id="excuseDialog" aria-labelledby="excuseTitle">
    <h2 id="excuseTitle"></h2>
    <form id="excuseForm">
      <div id="excuseMinutesField"><label for="excuseMinutes">Durée de la dispense (minutes)</label><input id="excuseMinutes" type="number" min="1" step="1" placeholder="Facultatif"></div>
      <div id="excuseDatesField" class="carnet-controls">
        <label for="excuseStart">Du <input id="excuseStart" type="date"></label>
        <label for="excuseEnd">Au (inclus) <input id="excuseEnd" type="date"></label>
      </div>
      <div class="actions">
        <button id="excuseRemove" class="danger" type="button" hidden>Retirer cette dispense</button>
        <button id="excuseCancel" type="button">Annuler</button><button class="primary">Enregistrer</button>
      </div>
    </form>
  </dialog>`;
  const dateField = $('attendanceDate');
  const history = $('attendanceHistory');
  const message = $('attendanceMessage');
  const handoff = $('attendanceHandoff');
  const absentTitle = $('attendanceAbsentTitle');
  const absentNames = $('attendanceAbsentNames');
  const activityField = $('attendanceActivity');
  dateField.value = carnetDay();
  $('attendanceActivities').replaceChildren(...carnetActivityNames().map(name => new Option(name)));

  const termDays = () => group.attendance?.[term] || {};
  const day = () => termDays()[dateField.value];
  const entry = id => day()?.entries?.[id] || {};
  const activeExemption = id => carnetStudentExemptions(group, term, id).find(period =>
    period.start <= dateField.value && period.end >= dateField.value);

  const currentActivity = () => activityField.value.trim().slice(0, 40);
  function syncActivity() {
    // Séance déjà enregistrée : son activité. Nouvelle date : celle de la dernière séance.
    activityField.value = day() ? day().activity || '' : carnetActivityBefore(group, dateField.value);
  }

  function writeDay(entries, finalized = false) {
    const date = dateField.value;
    if (!dateField.reportValidity()) return false;
    const record = {entries, finalized};
    const activity = currentActivity();
    if (activity) record.activity = activity;
    return carnetCommit(group, 'attendance', {...group.attendance, [term]: {...termDays(), [date]: record}}, term);
  }

  function updateStudent(studentId, fields) {
    const updated = {...entry(studentId), ...fields};
    const entries = {...day()?.entries, [studentId]: updated};
    if (writeDay(entries)) paint();
  }

  let editing;
  function openExemption(student, long) {
    if (carnetTermLocked(group, term) || !dateField.reportValidity()) return;
    const period = long ? activeExemption(student.id) : null;
    const current = entry(student.id);
    editing = {student, long, period};
    $('excuseTitle').textContent = (long ? 'Dispense longue durée' : 'Dispense pour la séance') + ' · ' + student.name;
    $('excuseMinutesField').hidden = long;
    $('excuseDatesField').hidden = !long;
    $('excuseStart').required = $('excuseEnd').required = long;
    $('excuseStart').value = period?.start || dateField.value;
    $('excuseEnd').value = period?.end || dateField.value;
    $('excuseEnd').min = $('excuseStart').value;
    $('excuseMinutes').value = long ? '' : current.minutes || '';
    $('excuseRemove').hidden = long ? !period : !current.excused;
    $('excuseDialog').showModal();
  }

  $('excuseStart').onchange = () => { $('excuseEnd').min = $('excuseStart').value; };
  $('excuseCancel').onclick = () => $('excuseDialog').close();
  function writeExemption(replacement) {
    const {student, period} = editing;
    const periods = (group.exemptions?.[student.id] || []).filter(item => item !== period);
    if (replacement) periods.push(replacement);
    if (!carnetCommit(group, 'exemptions', {...group.exemptions, [student.id]: periods}, term)) return;
    $('excuseDialog').close();
    paint();
  }
  $('excuseForm').onsubmit = event => {
    event.preventDefault();
    if (editing.long) {
      writeExemption({start: $('excuseStart').value, end: $('excuseEnd').value});
    } else {
      updateStudent(editing.student.id, {excused: true, minutes: Number($('excuseMinutes').value) || null});
      $('excuseDialog').close();
    }
  };
  $('excuseRemove').onclick = () => {
    if (editing.long) writeExemption(null);
    else {
      updateStudent(editing.student.id, {excused: false, minutes: null});
      $('excuseDialog').close();
    }
  };

  function paint() {
    const dates = Object.keys(termDays()).sort().reverse();
    history.replaceChildren(new Option('Choisir une séance', ''), ...dates.map(date => {
      const activity = termDays()[date]?.activity;
      return new Option(carnetDate(date) + (activity ? ' · ' + activity : ''), date);
    }));
    history.value = day() ? dateField.value : '';
    const total = {present: 0, absent: 0, forgot: 0, excused: 0};
    const absences = [];
    const rows = students.map(student => {
      const state = entry(student.id);
      const long = activeExemption(student.id);
      if (state.absent) {
        total.absent++;
        absences.push(student.name);
      }
      else {
        total.present++;
        if (state.forgot) total.forgot++;
        if (state.excused || long) total.excused++;
      }
      const row = document.createElement('tr');
      row.classList.toggle('carnet-absent', Boolean(state.absent));
      row.innerHTML = `<th scope="row"><span class="carnet-student"></span></th><td></td>`;
      const photo = RosterPortraits.photo(student.portrait);
      row.querySelector('.carnet-student').append(carnetPortraitTrigger(student, photo), carnetStudentName(group, term, student));
      const actions = document.createElement('div');
      actions.className = 'attendance-actions';
      function status(label, icon, color, pressed, apply) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `attendance-status ${color}`;
        button.disabled = locked;
        button.setAttribute('aria-pressed', String(Boolean(pressed)));
        const symbol = document.createElement('span');
        symbol.textContent = icon;
        symbol.setAttribute('aria-hidden', 'true');
        button.append(symbol, document.createTextNode(label));
        button.onclick = apply;
        actions.append(button);
      }
      status('Présent', '✓', 'tool-green', !state.absent, () => updateStudent(student.id, {absent: false}));
      status('Absent', '×', 'tool-red', state.absent, () => updateStudent(student.id, {absent: true}));
      status('Oubli', '!', 'tool-amber', state.forgot, () => updateStudent(student.id, {forgot: !state.forgot}));
      status(state.minutes ? `Disp. · ${state.minutes} min` : 'Disp. séance', '◷', 'tool-blue', state.excused, () => openExemption(student, false));
      status('Disp. longue', '▦', 'tool-purple', long, () => openExemption(student, true));
      row.lastElementChild.append(actions);
      if (long) {
        const periodLabel = document.createElement('small');
        periodLabel.textContent = `Dispense du ${carnetDate(long.start)} au ${carnetDate(long.end)}`;
        row.lastElementChild.append(periodLabel);
      }
      return row;
    });
    const count = (number, word) => `${number} ${word}${number > 1 ? 's' : ''}`;
    $('attendanceSummary').textContent = `${count(total.present, 'présent')} · ${count(total.absent, 'absent')} · Parmi les présents, ${count(total.excused, 'dispensé')} et ${count(total.forgot, 'oubli')}`;
    $('attendanceRows').replaceChildren(...rows);
    handoff.hidden = day()?.finalized !== true;
    absentTitle.textContent = absences.length ? `${count(absences.length, 'absent')} à signaler dans PRONOTE` : 'Aucun absent à signaler dans PRONOTE';
    absentNames.hidden = !absences.length;
    absentNames.replaceChildren(...absences.map(name => {
      const item = document.createElement('li');
      item.textContent = name;
      return item;
    }));
    message.textContent = day() ? '' : locked ? 'Aucun appel enregistré pour cette date.' : 'Un élève est présent par défaut. Coche les exceptions avant d’enregistrer.';
  }

  dateField.oninput = () => { syncActivity(); paint(); };
  history.onchange = () => { if (history.value) dateField.value = history.value; syncActivity(); paint(); };
  activityField.disabled = locked;
  activityField.onchange = () => {
    activityField.value = currentActivity();
    // La séance n'existe pas encore : l'activité sera enregistrée avec le premier pointage.
    if (!day()) return;
    if (writeDay(day().entries || {}, day().finalized === true)) {
      paint();
      notify(activityField.value ? `Activité « ${activityField.value} » enregistrée pour cette séance.` : 'Activité retirée de cette séance.');
    } else syncActivity();
  };
  $('finishAttendance').disabled = locked || !students.length;
  $('finishAttendance').onclick = () => {
    if (!writeDay(day()?.entries || {}, true)) return;
    paint();
    message.textContent = 'Appel enregistré dans le carnet.';
    absentTitle.focus({preventScroll: true});
    handoff.scrollIntoView({block: 'end'});
  };

  if (locked && !day()) dateField.value = Object.keys(termDays()).sort().at(-1) || dateField.value;
  syncActivity();
  paint();
}

function classeurLink(group, term) {
  return `./classeur/#classe=${encodeURIComponent(group.id)}&t=${encodeURIComponent(term)}`;
}

function renderCarnetEvaluations(group, term, students) {
  const panel = $('carnetContent');
  const tables = (group.classeur?.tables || []).filter(table => table.trimester === 'T' + term);
  const others = (group.classeur?.tables || []).length - tables.length;
  const observed = table => students.filter(student => {
    const result = table.results?.[student.id];
    return result && (result.status || result.comment || result.drawing || result.note !== '' && result.note != null ||
      Object.values(result.levels || {}).some(Boolean) || result.ccf);
  }).length;
  const link = classeurLink(group, term);
  panel.innerHTML = `<section class="carnet-panel">
    <div class="evaluations-launch">
      <div>
        <h2>Évaluations du trimestre ${esc(term)}</h2>
        <p class="muted">Compétences et degrés, mode terrain avec groupes, CCF, bilan du trimestre et remarques.</p>
      </div>
      <a class="button primary" href="${link}">Ouvrir les évaluations</a>
    </div>
    ${tables.length ? `<ul class="evaluations-list">${tables.map(table => `<li><a href="${link}" data-eval-id="${esc(table.id)}"><strong>${esc(table.name)}</strong>
      <span class="muted">${observed(table)} / ${students.length} élève${students.length > 1 ? 's' : ''} observé${observed(table) > 1 ? 's' : ''}</span></a></li>`).join('')}</ul>`
      : `<p class="muted">Aucune évaluation pour ce trimestre.${others ? ` ${others} évaluation${others > 1 ? 's' : ''} dans les autres trimestres.` : ''}</p>`}
    <div id="legacyGrades"></div>
  </section>`;
  // Appui long sur une évaluation : proposer de la supprimer.
  for (const item of panel.querySelectorAll('[data-eval-id]')) {
    let timer;
    let start;
    let pressed = false;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    const remove = () => {
      pressed = true;
      const table = (group.classeur?.tables || []).find(entry => entry.id === item.dataset.evalId);
      if (!table) return;
      if (carnetTermLocked(group, term)) { alert('Ce trimestre est verrouillé.'); return; }
      if (!confirm(`Supprimer l’évaluation « ${table.name} », ses notes et ses observations ?`)) return;
      const classeur = {...group.classeur, tables: group.classeur.tables.filter(entry => entry.id !== table.id)};
      if (carnetCommit(group, 'classeur', classeur, term)) renderCarnetEvaluations(group, term, students);
    };
    item.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      cancel();
      pressed = false;
      start = [event.clientX, event.clientY];
      timer = setTimeout(() => { cancel(); if (navigator.vibrate) navigator.vibrate(15); remove(); }, 650);
    });
    item.addEventListener('pointermove', event => {
      if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel();
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) item.addEventListener(type, cancel);
    item.addEventListener('contextmenu', event => { event.preventDefault(); cancel(); if (!pressed) remove(); });
    item.addEventListener('click', event => { if (pressed) { event.preventDefault(); pressed = false; } });
  }
  if ((group.evaluations?.[term] || []).length) {
    const legacy = document.createElement('details');
    legacy.className = 'legacy-grades';
    legacy.innerHTML = '<summary>Anciennes notes du carnet</summary><div id="legacyGradesContent"></div>';
    $('legacyGrades').append(legacy);
    const holder = $('carnetContent');
    holder.id = 'carnetContentMain';
    $('legacyGradesContent').id = 'carnetContent';
    renderCarnetGrades(group, term, students);
    $('carnetContent').id = 'legacyGradesContent';
    holder.id = 'carnetContent';
  }
}

function renderCarnetGrades(group, term, students) {
  const panel = $('carnetContent');
  const locked = carnetTermLocked(group, term);
  const evaluations = group.evaluations?.[term] || [];
  panel.innerHTML = `<section class="carnet-panel">
    <div class="carnet-controls">
      <button id="newEvaluation" class="primary" ${locked ? 'disabled' : ''}>Ajouter une évaluation</button>
      <p class="muted">Les moyennes sont ramenées sur 20 et pondérées par les coefficients.${!locked && evaluations.length ? ' Appui long sur le titre d’une évaluation pour la supprimer.' : ''}</p>
    </div>
    <div class="carnet-table-wrap"><table class="carnet-table grade-table">
      <thead><tr><th scope="col">Élève</th>${evaluations.map(item =>
        `<th scope="col" ${locked ? '' : `class="evaluation-head" data-evaluation="${esc(item.id)}" title="Appui long pour supprimer"`}>${esc(item.name)}<small>/${item.maximum} · coef. ${item.weight}</small></th>`).join('')}<th scope="col">Moyenne /20</th></tr></thead>
      <tbody></tbody>
    </table></div>
  </section>
  <dialog id="evaluationDialog" aria-labelledby="evaluationTitle"><h2 id="evaluationTitle">Nouvelle évaluation</h2>
    <form id="evaluationForm">
      <label for="evaluationName">Nom de l’évaluation</label><input id="evaluationName" required maxlength="80">
      <div class="carnet-controls">
        <label for="evaluationMaximum">Barème <input id="evaluationMaximum" type="number" min="0.01" step="0.01" value="20" required></label>
        <label for="evaluationWeight">Coefficient <input id="evaluationWeight" type="number" min="0.01" step="0.01" value="1" required></label>
      </div>
      <div class="actions"><button id="evaluationCancel" type="button">Annuler</button><button class="primary">Ajouter</button></div>
    </form>
  </dialog>`;
  const table = panel.querySelector('tbody');
  for (const student of students) {
    const row = document.createElement('tr');
    row.innerHTML = '<th scope="row"><span class="carnet-student"></span></th>';
    row.querySelector('.carnet-student').append(RosterPortraits.photo(student.portrait), carnetStudentName(group, term, student));
    const result = document.createElement('td');
    result.className = 'carnet-average';
    result.textContent = carnetAverage(evaluations, student.id);
    for (const evaluation of evaluations) {
      const cell = document.createElement('td');
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = evaluation.maximum;
      input.step = 'any';
      input.value = evaluation.scores[student.id] ?? '';
      input.readOnly = locked;
      input.setAttribute('aria-label', `Note ${evaluation.name} · ${student.name}`);
      input.onchange = () => {
        if (!input.reportValidity()) return;
        const current = group.evaluations[term];
        const previous = current.find(item => item.id === evaluation.id);
        const scores = {...previous.scores};
        if (input.value === '') delete scores[student.id];
        else scores[student.id] = input.valueAsNumber;
        if (carnetCommit(group, 'evaluations', {...group.evaluations, [term]: current.map(item =>
          item.id === evaluation.id ? {...item, scores} : item)}, term)) result.textContent = carnetAverage(group.evaluations[term], student.id);
        else input.value = previous.scores[student.id] ?? '';
      };
      cell.append(input);
      row.append(cell);
    }
    row.append(result);
    table.append(row);
  }
  function removeEvaluation(id) {
    const current = group.evaluations?.[term] || [];
    const evaluation = current.find(item => item.id === id);
    if (!evaluation || carnetTermLocked(group, term)) return;
    const count = Object.values(evaluation.scores).filter(Number.isFinite).length;
    const notes = count ? ` et ses ${count} note${count === 1 ? '' : 's'}` : '';
    if (!confirm(`Supprimer l’évaluation « ${evaluation.name} »${notes} ?\n\nLes moyennes seront recalculées. Cette action est définitive.`)) return;
    if (carnetCommit(group, 'evaluations', {...group.evaluations, [term]: current.filter(item => item.id !== id)}, term)) {
      renderCarnetGrades(group, term, students);
      notify(`Évaluation « ${evaluation.name} » supprimée.`);
    }
  }
  for (const head of panel.querySelectorAll('[data-evaluation]')) {
    let timer = null;
    let start = null;
    const cancel = () => { clearTimeout(timer); timer = null; head.classList.remove('pressing'); };
    head.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      start = [event.clientX, event.clientY];
      head.classList.add('pressing');
      timer = setTimeout(() => { cancel(); removeEvaluation(head.dataset.evaluation); }, 650);
    });
    head.addEventListener('pointermove', event => {
      if (timer && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel();
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) head.addEventListener(type, cancel);
    head.addEventListener('contextmenu', event => {
      event.preventDefault();
      cancel();
      removeEvaluation(head.dataset.evaluation);
    });
  }
  $('newEvaluation').onclick = () => $('evaluationDialog').showModal();
  $('evaluationCancel').onclick = () => $('evaluationDialog').close();
  $('evaluationForm').onsubmit = event => {
    event.preventDefault();
    const name = $('evaluationName').value.trim();
    if (!name) return;
    const item = {id: uid(), name, maximum: $('evaluationMaximum').valueAsNumber, weight: $('evaluationWeight').valueAsNumber, scores: {}};
    if (carnetCommit(group, 'evaluations', {...group.evaluations, [term]: [...evaluations, item]}, term)) renderCarnetGrades(group, term, students);
  };
}
