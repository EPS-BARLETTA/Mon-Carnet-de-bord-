'use strict';

// Espace professeur principal : import des bulletins PRONOTE, analyse et proposition de remarque.
// Les bulletins sont rangés dans la classe : group.ppBulletins[trimestre][idÉlève] (sauvegardés et chiffrés avec le carnet).
const PPPanel = (() => {
  const MENTIONS = {felicitations: 'Félicitations', encouragements: 'Encouragements'};
  let variant = 0;

  const store = (group, term) => group.ppBulletins?.[term] || {};
  const previousTerm = term => String(Number(term) - 1);

  function marked(parts) {
    return parts.map(part => {
      if (part.tone === 'pos') return `<mark class="pp-pos">${esc(part.text)}</mark>`;
      if (part.tone === 'neg') return `<mark class="pp-neg">${esc(part.text)}</mark>`;
      if (part.tone === 'fix') return `<span class="pp-fix"><u>${esc(part.text)}</u> <span class="pp-corr">(${esc(part.fix)})</span></span>`;
      return esc(part.text);
    }).join('');
  }

  // Surlignage proposé par l'IA : extraits exacts repérés dans le texte.
  function aiParts(text, info) {
    const marks = [];
    const add = (needle, tone, fix) => {
      if (!needle || typeof needle !== 'string') return;
      const at = text.indexOf(needle);
      if (at >= 0) marks.push({start: at, end: at + needle.length, tone, fix});
    };
    for (const item of info?.corrections || []) add(item.erreur, 'fix', item.correction);
    for (const item of info?.negatif || []) add(item, 'neg');
    for (const item of info?.positif || []) add(item, 'pos');
    const kept = [];
    for (const mark of marks) if (!kept.some(other => mark.start < other.end && other.start < mark.end)) kept.push(mark);
    kept.sort((a, b) => a.start - b.start);
    const parts = [];
    let cursor = 0;
    for (const mark of kept) {
      if (mark.start > cursor) parts.push({text: text.slice(cursor, mark.start), tone: ''});
      parts.push({text: text.slice(mark.start, mark.end), tone: mark.tone, fix: mark.fix});
      cursor = mark.end;
    }
    if (cursor < text.length) parts.push({text: text.slice(cursor), tone: ''});
    return parts;
  }

  function noteClass(subject) {
    if (subject.note === null) return '';
    if (subject.level === 'fort') return 'pp-good';
    if (subject.level === 'faible') return 'pp-bad';
    return '';
  }

  function render(container, context, message = '') {
    const {group, term, student, locked} = context;
    const bulletin = store(group, term)[student.id];
    const previous = store(group, previousTerm(term))[student.id] || null;
    const count = Object.keys(store(group, term)).length;
    let html = `<div class="pp-head"><h3>Bulletin PRONOTE</h3><div class="actions">
      ${locked ? '' : `<button type="button" class="pp-import">Importer des bulletins (PDF)</button>`}
      ${bulletin ? '<button type="button" class="pp-copy-ia">Copier pour une IA (anonymisé)</button>' : ''}
      ${bulletin && !locked ? '<button type="button" class="pp-paste-ia">Coller la réponse de l’IA</button>' : ''}
      ${bulletin && !locked ? '<button type="button" class="danger pp-remove">Retirer ce bulletin</button>' : ''}
      ${count > 1 && !locked ? '<button type="button" class="danger pp-remove-all">Retirer tous les bulletins du trimestre</button>' : ''}
      </div><input type="file" class="pp-file" accept="application/pdf,.pdf" multiple hidden></div>
      <p class="muted pp-status" role="status">${message ? esc(message) : count ? `${count} bulletin${count > 1 ? 's' : ''} importé${count > 1 ? 's' : ''} pour ce trimestre.` : 'Importe le PDF des bulletins de la classe (ou d’un élève) exporté depuis PRONOTE. Il est lu dans l’appareil.'}</p>`;
    if (!bulletin) {
      container.innerHTML = html;
      bind(container, context, null, null);
      return;
    }
    const result = PPAnalyse.analyse(bulletin, previous);
    const ia = bulletin.ia || null;
    const iaFor = name => ia?.matieres?.find(item => item.matiere === name);
    // Nombre de fautes signalées (liste de l'appareil, ou relecture de l'IA).
    const fixes = (result?.subjects || []).reduce((total, subject) => total + [subject.appreciation, ...(subject.teachers || []).map(teacher => teacher.appreciation)]
      .reduce((sum, text) => sum + (ia ? aiParts(text || '', iaFor(subject.name)) : PPAnalyse.highlight(text || '')).filter(part => part.tone === 'fix').length, 0), 0);
    html += `<p class="pp-summary"><strong>Moyenne ${PPAnalyse.format(result.average)}</strong> (classe ${PPAnalyse.format(result.classAverage)})
      · Bilan <strong>${PPAnalyse.LEVELS[result.level]}</strong>
      ${result.trend !== null ? `· <span class="${result.trend >= 0 ? 'pp-good' : 'pp-bad'}">${result.trend >= 0 ? '+' : ''}${PPAnalyse.format(result.trend)} depuis le T${previousTerm(term)}</span>` : ''}
      ${bulletin.life?.text ? `<br><span class="muted">${esc(bulletin.life.text)}</span>` : ''}</p>
      <div class="pp-table-wrap"><table class="pp-table"><thead><tr><th>Matière</th><th>Élève</th><th>Classe</th><th>Appréciation</th></tr></thead><tbody>
      ${result.subjects.map(subject => {
        const info = iaFor(subject.name);
        const show = text => marked(ia ? aiParts(text, info) : PPAnalyse.highlight(text));
        const rows = [`<tr><th scope="row">${esc(subject.label)}${subject.delta !== null && subject.delta !== undefined ? `<small class="${subject.delta >= 0 ? 'pp-good' : 'pp-bad'}">${subject.delta >= 0 ? '+' : ''}${PPAnalyse.format(subject.delta)}</small>` : ''}</th>
          <td class="${noteClass(subject)}">${PPAnalyse.format(subject.note)}</td><td>${PPAnalyse.format(subject.classAverage)}</td><td>${show(subject.appreciation || '')}</td></tr>`];
        for (const teacher of subject.teachers || []) {
          rows.push(`<tr class="pp-sub"><th scope="row"></th><td>${PPAnalyse.format(teacher.note)}</td><td>${PPAnalyse.format(teacher.classAverage)}</td><td>${show(teacher.appreciation || '')}</td></tr>`);
        }
        return rows.join('');
      }).join('')}</tbody></table></div>
      <p class="pp-fix-count ${fixes ? 'has-fix' : ''}">${fixes ? `${fixes} faute${fixes > 1 ? 's' : ''} repérée${fixes > 1 ? 's' : ''} : soulignée${fixes > 1 ? 's' : ''} en rouge, avec la correction entre parenthèses.`
        : ia ? 'Aucune faute repérée par l’IA dans les appréciations.' : 'Aucune faute courante repérée. La vérification de l’appareil ne connaît qu’une liste de fautes fréquentes : pour une vraie relecture, utilise l’aide IA.'}</p>
      <p class="muted pp-legend"><mark class="pp-pos">positif</mark> <mark class="pp-neg">négatif</mark> <span class="pp-fix"><u>faute</u> <span class="pp-corr">(correction)</span></span>
        ${ia ? ` · Analyse IA du ${esc(new Date(ia.date).toLocaleDateString('fr-FR'))} <button type="button" class="link-button pp-ia-clear">Revenir à l’analyse de l’appareil</button>` : ' · Analyse faite dans l’appareil'}</p>
      <div class="pp-synthesis">
        <div><h4>Points forts</h4><ul>${(ia?.points_forts || result.forts).map(item => `<li>${esc(item)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div>
        <div><h4>Points à travailler</h4><ul>${(ia?.points_faibles || result.faibles).map(item => `<li>${esc(item)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div>
      </div>
      ${locked ? '' : `<div class="pp-propose">
        <div class="actions">
          <button type="button" class="primary pp-remark">${context.hasRemark?.() ? 'Reformuler la remarque' : 'Proposer une remarque'}</button>
          <button type="button" class="pp-remark-clear"${context.hasRemark?.() ? '' : ' hidden'}>Effacer la remarque</button>
          ${ia?.remarque ? '<button type="button" class="pp-remark-ia">Remarque de l’IA</button>' : ''}
        </div>
        ${suggestion(ia ? ia.mention : result.mention, ia?.justification)}
      </div>`}`;
    container.innerHTML = html;
    bind(container, context, result, bulletin);
  }

  function suggestion(mention, why) {
    if (!MENTIONS[mention]) return `<p class="muted">Mention suggérée : aucune.${why ? ` — ${esc(why)}` : ''}</p>`;
    return `<p class="pp-mention">Mention suggérée : <strong>${MENTIONS[mention]}</strong>${why ? ` <span class="muted">— ${esc(why)}</span>` : ''}
      <button type="button" class="pp-check" data-mention="${mention}">Cocher</button></p>`;
  }

  function bind(container, context, result, bulletin) {
    const {group, term, student} = context;
    const status = container.querySelector('.pp-status');
    const importButton = container.querySelector('.pp-import');
    importButton?.addEventListener('click', () => container.querySelector('.pp-file').click());
    container.querySelector('.pp-file')?.addEventListener('change', async event => {
      const files = [...event.target.files];
      event.target.value = '';
      if (!files.length) {
        status.textContent = 'Aucun fichier choisi.';
        return;
      }
      // Retour bien visible pendant la lecture, pour ne jamais rester sans réponse.
      status.classList.add('pp-busy');
      if (importButton) importButton.disabled = true;
      const say = text => { status.textContent = text; };
      say(`Fichier reçu : ${files.map(file => file.name).join(', ')}`);
      status.scrollIntoView({block: 'center', behavior: 'smooth'});
      try {
        const found = [];
        for (const file of files) {
          if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) throw Error(`« ${file.name} » n’est pas un PDF.`);
          found.push(...await PronoteBulletin.readPdf(await file.arrayBuffer(), say));
        }
        if (!found.length) throw Error('Aucun bulletin reconnu dans ce PDF. Est-ce bien le PDF des bulletins exporté depuis PRONOTE ?');
        render(container, context, importBulletins(context, found));
      } catch (error) {
        say(`Import impossible : ${error.message || 'lecture impossible.'}`);
        status.classList.add('pp-error');
      } finally {
        status.classList.remove('pp-busy');
        if (importButton) importButton.disabled = false;
      }
    });
    const refresh = () => {
      const has = Boolean(context.hasRemark?.());
      const button = container.querySelector('.pp-remark');
      if (button) button.textContent = has ? 'Reformuler la remarque' : 'Proposer une remarque';
      const clear = container.querySelector('.pp-remark-clear');
      if (clear) clear.hidden = !has;
    };
    container.querySelector('.pp-remark')?.addEventListener('click', () => {
      // Reformuler : une autre formulation à chaque appui, différente du texte actuel.
      // … et différente de la remarque du trimestre précédent (texte ou première phrase).
      const current = context.currentRemark?.() || '';
      const first = text => text.split(/(?<=[.!?])\s/)[0].trim().toLowerCase();
      const before = String(bulletinEntry(group, previousTerm(term), student.id).conseil || '').trim();
      const stale = text => text === current || (before && (text.trim() === before || first(text) === first(before)));
      let text = PPAnalyse.remark(result, student.name, variant++);
      for (let i = 0; i < 12 && stale(text); i++) text = PPAnalyse.remark(result, student.name, variant++);
      context.onRemark(text);
      refresh();
    });
    container.querySelector('.pp-remark-clear')?.addEventListener('click', () => {
      context.onClearRemark?.();
      refresh();
    });
    container.querySelector('.pp-remark-ia')?.addEventListener('click', () => {
      context.onRemark(String(bulletin.ia.remarque).replaceAll('[Prénom]', PPAnalyse.firstName(student.name)));
      refresh();
    });
    container.querySelector('.pp-ia-clear')?.addEventListener('click', () => {
      const {ia, ...rest} = bulletin;
      saveBulletin(context, student.id, rest);
      render(container, context);
    });
    container.querySelector('.pp-remove')?.addEventListener('click', () => {
      if (!confirm(`Retirer le bulletin importé de ${student.name} pour ce trimestre ? Son appréciation générale et sa mention ne sont pas touchées.`)) return;
      const all = {...(group.ppBulletins || {})};
      const termBulletins = {...(all[term] || {})};
      delete termBulletins[student.id];
      all[term] = termBulletins;
      if (!carnetCommit(group, 'ppBulletins', all, term)) return;
      CarnetStore.flush().catch(() => {});
      render(container, context, 'Bulletin retiré.');
    });
    container.querySelector('.pp-remove-all')?.addEventListener('click', () => {
      const total = Object.keys(store(group, term)).length;
      if (!confirm(`Retirer les ${total} bulletins importés de ce trimestre ? Les appréciations et mentions ne sont pas touchées.`)) return;
      const all = {...(group.ppBulletins || {})};
      delete all[term];
      if (!carnetCommit(group, 'ppBulletins', all, term)) return;
      CarnetStore.flush().catch(() => {});
      render(container, context, 'Bulletins du trimestre retirés.');
    });
    container.querySelector('.pp-check')?.addEventListener('click', event => context.onMention(event.target.dataset.mention));
    container.querySelector('.pp-copy-ia')?.addEventListener('click', async () => {
      const text = PPIA.prompt(bulletin, store(group, previousTerm(term))[student.id] || null, student.name, bulletinEntry(group, previousTerm(term), student.id).conseil);
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = 'Bulletin anonymisé copié, avec les consignes. Colle-le dans ton IA, puis recolle sa réponse ici.';
      } catch {
        status.textContent = 'Copie impossible sur cet appareil.';
      }
    });
    container.querySelector('.pp-paste-ia')?.addEventListener('click', () => {
      PPIA.askAnswer(answer => {
        saveBulletin(context, student.id, {...bulletin, ia: {...answer, date: new Date().toISOString()}});
        render(container, context, 'Réponse de l’IA enregistrée.');
      });
    });
  }

  function saveBulletin(context, studentId, bulletin, term = context.term) {
    const {group} = context;
    const all = {...(group.ppBulletins || {})};
    all[term] = {...(all[term] || {}), [studentId]: bulletin};
    if (!carnetCommit(group, 'ppBulletins', all, term)) throw Error('Enregistrement impossible.');
    CarnetStore.flush().catch(() => {});
  }

  // Associe chaque bulletin lu à un élève de la classe, par son nom.
  function importBulletins(context, found) {
    const {group, term, student} = context;
    const everyone = [...group.students, ...(group.withdrawnStudents || [])];
    const all = {...(group.ppBulletins || {})};
    const missing = [];
    let done = 0;
    const otherTerms = new Set();
    for (const bulletin of found) {
      let match = bulletin.name ? ClasseurImport.findStudent(everyone, bulletin.name) : null;
      if (!match && found.length === 1 && confirm(`Le nom du bulletin (« ${bulletin.name || 'illisible'} ») ne correspond à aucun élève. L’associer à ${student.name} ?`)) match = student;
      if (!match) {
        missing.push(bulletin.name || 'nom illisible');
        continue;
      }
      if (bulletin.sex && match.sex !== 'F' && match.sex !== 'M') match.sex = bulletin.sex;
      const target = bulletin.term || term;
      if (target !== term) otherTerms.add(target);
      all[target] = {...(all[target] || {}), [match.id]: {term: target, subjects: bulletin.subjects, life: bulletin.life, importedAt: new Date().toISOString()}};
      done++;
    }
    if (done && !carnetCommit(group, 'ppBulletins', all, term)) throw Error('Enregistrement impossible.');
    CarnetStore.flush().catch(() => {});
    const parts = [`${done} bulletin${done > 1 ? 's' : ''} importé${done > 1 ? 's' : ''}.`];
    if (otherTerms.size) parts.push(`Rangé${done > 1 ? 's' : ''} dans le trimestre ${[...otherTerms].join(', ')} indiqué sur le bulletin.`);
    if (missing.length) parts.push(`Non associé${missing.length > 1 ? 's' : ''} : ${missing.join(', ')}.`);
    return parts.join(' ');
  }

  return {render, resetVariant() { variant = 0; }};
})();

// Analyse par une IA de ton choix : le bulletin est anonymisé dans l'appareil, copié avec les consignes,
// puis la réponse de l'IA est recollée dans le carnet. Rien n'est envoyé automatiquement.
const PPIA = (() => {
  const strip = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function anonymizer(name) {
    const words = String(name || '').split(/[\s-]+/).filter(word => word.length >= 2);
    const first = PPAnalyse.firstName(name).split(/[\s-]+/).filter(Boolean);
    // « I » majuscule et « l » minuscule se confondent dans les noms saisis (« Iulia » / « lulia ») : on accepte les deux.
    const loose = word => escapeRegex(word).replace(/[Il]/g, '[Il]');
    const patterns = words.map(word => ({
      regex: new RegExp(`(?<![\\p{L}])${loose(word)}(?![\\p{L}])`, 'giu'),
      plain: new RegExp(`(?<![\\p{L}])${loose(strip(word))}(?![\\p{L}])`, 'giu'),
      replacement: first.some(part => strip(part).toLowerCase() === strip(word).toLowerCase()) ? '[Prénom]' : '[Nom]',
    }));
    // Prénom mal orthographié par un collègue (« Mathilde » pour « Matilde ») : un mot à une lettre près est masqué aussi.
    const near = (a, b) => {
      if (Math.abs(a.length - b.length) > 1) return false;
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
    };
    const firsts = first.map(part => strip(part).toLowerCase()).filter(part => part.length >= 4);
    return text => {
      let output = String(text || '');
      for (const item of patterns) output = output.replace(item.regex, item.replacement).replace(item.plain, item.replacement);
      if (firsts.length) output = output.replace(/\p{Lu}[\p{L}'’]{3,}/gu, word => firsts.some(part => near(strip(word).toLowerCase().replace(/[’']$/, ''), part)) ? '[Prénom]' : word);
      return output;
    };
  }

  function payload(bulletin, previous, name, previousRemark = '') {
    // Masque le nom de la classe ET celui lu dans le PDF, au cas où leur orthographe diffère.
    const hideClass = anonymizer(name);
    const hidePdf = bulletin.name && bulletin.name !== name ? anonymizer(bulletin.name) : text => text;
    const hide = text => hidePdf(hideClass(text));
    return {
      trimestre: Number(bulletin.term) || null,
      matieres: bulletin.subjects.map(subject => ({
        matiere: subject.name,
        moyenne_eleve: subject.note,
        moyenne_classe: subject.classAverage,
        appreciation: hide(subject.appreciation),
        enseignants_multiples: (subject.teachers || []).map(teacher => ({moyenne_eleve: teacher.note, moyenne_classe: teacher.classAverage, appreciation: hide(teacher.appreciation)})),
      })),
      vie_scolaire: bulletin.life ? {demi_journees_absence: bulletin.life.halfDays, non_justifiees: bulletin.life.unjustified, retards: bulletin.life.late} : null,
      trimestre_precedent: previous ? previous.subjects.map(subject => ({matiere: subject.name, moyenne_eleve: subject.note})) : null,
      remarque_trimestre_precedent: String(previousRemark || '').trim() ? hide(String(previousRemark).trim()) : null,
    };
  }

  const INSTRUCTIONS = `Tu aides un professeur principal de collège ou lycée français à préparer le conseil de classe.
On te donne le bulletin ANONYMISÉ d'un élève (désigné par [Prénom]) : pour chaque matière, la moyenne de l'élève, celle de la classe et l'appréciation de l'enseignant ; la vie scolaire ; parfois les moyennes du trimestre précédent et la remarque du professeur principal au trimestre précédent.

Réponds UNIQUEMENT par un objet JSON valide, sans texte autour, de la forme :
{
  "matieres": [{"matiere": "nom exact donné", "positif": ["extrait"], "negatif": ["extrait"], "corrections": [{"erreur": "extrait", "correction": "texte corrigé"}]}],
  "points_forts": ["phrase courte"],
  "points_faibles": ["phrase courte"],
  "remarque": "proposition de remarque de professeur principal",
  "mention": "felicitations" | "encouragements" | "aucune",
  "justification": "une phrase qui explique la mention proposée"
}

Règles :
- « positif » et « negatif » : courts extraits (2 à 8 mots) recopiés EXACTEMENT, caractère pour caractère, depuis l'appréciation de la matière ; positif = qualité, réussite, progrès ; negatif = difficulté, manque, attitude à corriger.
- « corrections » : uniquement les vraies fautes d'orthographe, de grammaire ou d'accord dans les appréciations ; « erreur » est recopiée EXACTEMENT (quelques mots autour de la faute) ; « correction » est la même portion corrigée. N'invente pas de faute, ne corrige pas le style.
- Points forts et faibles : synthèse de l'ensemble du bulletin (matières, attitude, travail, vie scolaire, évolution), 2 à 5 éléments chacun, sans répéter les notes.
- Remarque : écrite dans le style du professeur principal décrit ci-dessous, en français soigné. Longueur adaptée à l'élève : 1 à 2 phrases (150 à 300 caractères) pour un excellent bilan sans réserve ; 3 à 4 phrases (300 à 550 caractères) quand il y a des points à travailler ; jamais plus de 600 caractères.
- Style du professeur principal :
  • Plus le bilan est bon, plus la remarque est courte : un excellent élève peut n'avoir qu'une phrase (« Un excellent trimestre à tous points de vue. Poursuivez ainsi. », « Un second trimestre à l'image du premier : excellent. »).
  • Il parle au nom du conseil (« nous », « vos enseignants », « l'ensemble de l'équipe pédagogique ») et mêle la troisième personne et le vouvoiement dans la même remarque (« Un très bon trimestre pour [Prénom]. Vos enseignants soulignent… Poursuivez ainsi. »).
  • Première phrase : un bilan d'ensemble net et varié (« Un excellent trimestre pour [Prénom]. », « Le bilan ce trimestre est plus que satisfaisant pour [Prénom]. », « Quel splendide bilan, [Prénom] ! », « Un bilan trimestriel satisfaisant mais perfectible. », « Des résultats en baisse ce trimestre. », « Le bilan reste mitigé. », « En termes de résultats, le bilan est satisfaisant. »). Il ouvre parfois par les qualités elles-mêmes (« Travailleur et investi, [Prénom] réalise un excellent trimestre. », « Sérieuse, travailleuse, exemplaire : ces adjectifs reviennent dans chaque remarque de vos enseignants. »).
  • Il s'appuie sur ce que disent les enseignants : qualités précises (sérieux, rigueur, dynamisme, curiosité, créativité, implication, exemplarité) et attitude (participation, concentration, bavardages, confiance en soi).
  • Il regroupe volontiers les matières par blocs quand plusieurs vont ensemble (« le bloc scientifique », « le bloc littéraire et d'expression ») et peut dire d'un très bon élève qu'il fait partie « des éléments moteurs de la classe ».
  • Il nomme précisément les matières fragiles (« Attention cependant en physique-chimie où le niveau reste fragile. ») et donne un conseil concret, pas seulement un constat (« il vous faudra sortir de votre zone de confort et participer davantage », « un travail personnel plus régulier sera nécessaire »).
  • Il tient compte du moment de l'année (champ « trimestre ») : au 1er trimestre, regard vers le suivant (« laissant présager une très belle année scolaire », « nous comptons sur vous au prochain trimestre ») ; au 2e, la fin d'année (« pour finir l'année en beauté », « au dernier trimestre ») ; au 3e, le bilan annuel et l'an prochain (« qui vient clôturer une belle année scolaire », « l'an prochain »).
  • Si le trimestre précédent est connu, il relève l'évolution (« [Prénom] a su prendre en compte les remarques du précédent trimestre pour progresser. Bravo ! », « Attention à ce relâchement. »).
  • Si « remarque_trimestre_precedent » est fourni : ne reprends ni sa première phrase ni ses formules, écris une remarque nouvelle ; dis si les conseils donnés alors ont été suivis (progrès, points toujours à travailler).
  • Ton bienveillant mais exigeant, expressif et chaleureux ; il peut utiliser des tournures vivantes (« osez vous mettre en avant », « vous avez du potentiel et nous souhaiterions vous voir rayonner en classe », « ne vous reposez pas sur vos lauriers », « surprenez-nous ! »), sans en abuser.
  • Dernière phrase : un encouragement adapté (« Poursuivez ainsi. », « Ne changez rien. », « Conservez ce bel état d'esprit. », « Vous en êtes largement capable. », « Nous vous en savons largement capable. », « À vous de jouer ! », « Nous comptons sur vous. », « Ne vous découragez pas. »).
  • Évite les formules creuses et répétitives (« de bons résultats, poursuivez ainsi » sans rien d'autre) : chaque remarque doit être propre à l'élève.
  Utilise [Prénom] pour désigner l'élève. Ne cite aucun enseignant. N'invente aucune information absente du bulletin. N'écris pas la mention dans la remarque.
- Mention : félicitations pour un excellent bilan sans réserve ; encouragements pour un bilan satisfaisant porté par les efforts ou les progrès ; sinon aucune.`;

  // Texte prêt à coller dans une IA : consignes + bulletin anonymisé (aucun nom).
  function prompt(bulletin, previous, name, previousRemark = '') {
    return `${INSTRUCTIONS}\n\nVoici le bulletin anonymisé (format JSON) :\n${JSON.stringify(payload(bulletin, previous, name, previousRemark), null, 1)}`;
  }

  // Le copier-coller depuis une app d'IA abîme parfois le texte : entités « &#x20; », « \ » en fin de ligne,
  // caractères échappés à la manière Markdown (« \[ », « \_ »), guillemets typographiques. On répare avant de lire.
  function repair(raw) {
    return raw
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\u00a0|\u202f/g, ' ')
      .replace(/\\[ \t]*(\r?\n)/g, '$1')
      .replace(/\\(?!["\\/bfnrtu])/g, '');
  }
  function parseJson(text) {
    const cut = value => {
      const start = value.indexOf('{');
      const end = value.lastIndexOf('}');
      if (start < 0 || end < start) throw Error('Je ne trouve pas de réponse au format attendu. Colle toute la réponse de l’IA.');
      return value.slice(start, end + 1);
    };
    const attempts = [text, repair(text), repair(text).replace(/[“”«»]/g, '"')];
    let problem;
    for (const attempt of attempts) {
      try { return JSON.parse(cut(attempt)); } catch (error) { problem = error; }
    }
    throw Error(problem?.message?.startsWith('Je ne trouve') ? problem.message : 'Réponse illisible, même après réparation. Dans l’app d’IA, utilise le bouton « Copier » sous la réponse, puis colle-la ici.');
  }

  function extract(text) {
    const data = parseJson(text);
    if (!data || typeof data !== 'object' || (!Array.isArray(data.matieres) && !data.remarque)) throw Error('La réponse ne correspond pas au format demandé.');
    const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, 12) : [];
    return {
      matieres: (Array.isArray(data.matieres) ? data.matieres : []).filter(item => item && typeof item.matiere === 'string').map(item => ({
        matiere: item.matiere, positif: list(item.positif), negatif: list(item.negatif),
        corrections: (Array.isArray(item.corrections) ? item.corrections : []).filter(fix => fix && typeof fix.erreur === 'string' && typeof fix.correction === 'string').slice(0, 12),
      })),
      points_forts: list(data.points_forts), points_faibles: list(data.points_faibles),
      remarque: typeof data.remarque === 'string' ? data.remarque.slice(0, 2000) : '',
      mention: ['felicitations', 'encouragements'].includes(data.mention) ? data.mention : 'aucune',
      justification: typeof data.justification === 'string' ? data.justification.slice(0, 300) : '',
    };
  }

  function askAnswer(done) {
    let dialog = document.getElementById('ppAnswerDialog');
    if (!dialog) {
      document.body.insertAdjacentHTML('beforeend', `<dialog id="ppAnswerDialog" aria-labelledby="ppAnswerTitle"><form method="dialog" class="pp-answer">
        <h2 id="ppAnswerTitle">Réponse de l’IA</h2>
        <p class="muted">Colle ici toute la réponse de l’IA (elle commence par une accolade « { »).</p>
        <textarea id="ppAnswerText" rows="10"></textarea>
        <p id="ppAnswerError" class="phrase-error" role="alert" hidden></p>
        <div class="actions"><button type="button" id="ppAnswerCancel">Annuler</button><button class="primary" id="ppAnswerOk" type="submit">Enregistrer</button></div>
      </form></dialog>`);
      dialog = document.getElementById('ppAnswerDialog');
    }
    const area = document.getElementById('ppAnswerText');
    const error = document.getElementById('ppAnswerError');
    area.value = '';
    error.hidden = true;
    document.getElementById('ppAnswerCancel').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      try {
        const answer = extract(area.value);
        dialog.close();
        done(answer);
      } catch (problem) {
        error.textContent = problem.message || 'Réponse illisible.';
        error.hidden = false;
      }
    };
    dialog.showModal();
    area.focus();
  }

  return {payload, anonymizer, prompt, extract, askAnswer};
})();
