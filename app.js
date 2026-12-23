(() => {
  'use strict';

  const STORAGE_KEY_SUBJECTS = 'bunkBuddy.subjects.v1';
  const STORAGE_KEY_TARGET = 'bunkBuddy.target.v1';

  const SAMPLE_SUBJECTS = [
    { name: 'Data Structures & Algorithms', held: 40, attended: 35 },
    { name: 'Operating Systems', held: 32, attended: 24 },
    { name: 'Database Management', held: 30, attended: 20 },
    { name: 'Computer Networks', held: 28, attended: 26 },
  ];

  let targetPercent = loadTarget();
  let subjects = loadSubjects();

  const targetPills = document.querySelectorAll('.pill[data-target]');
  const targetInput = document.getElementById('target-input');

  const heldInput = document.getElementById('held-input');
  const attendedInput = document.getElementById('attended-input');
  const calcError = document.getElementById('calc-error');
  const simAttendBtn = document.getElementById('sim-attend-btn');
  const simBunkBtn = document.getElementById('sim-bunk-btn');
  const resetCalcBtn = document.getElementById('reset-calc-btn');
  const quickSubjectName = document.getElementById('quick-subject-name');
  const saveToSubjectsBtn = document.getElementById('save-to-subjects-btn');

  const resultPanel = document.getElementById('result-panel');
  const statusBadge = document.getElementById('status-badge');
  const ratioDisplay = document.getElementById('ratio-display');
  const percentageDisplay = document.getElementById('percentage-display');
  const percentageDelta = document.getElementById('percentage-delta');
  const meterProgressbar = document.getElementById('meter-progressbar');
  const meterFill = document.getElementById('meter-fill');
  const meterMarker = document.getElementById('meter-marker');
  const meterMarkerLabel = document.getElementById('meter-marker-label');
  const verdictHeadline = document.getElementById('verdict-headline');
  const verdictDetail = document.getElementById('verdict-detail');
//subject tracking
  const loadSamplesBtn = document.getElementById('load-samples-btn');
  const clearSubjectsBtn = document.getElementById('clear-subjects-btn');
  const summaryStrip = document.getElementById('summary-strip');
  const summaryPercent = document.getElementById('summary-percent');
  const summaryRatio = document.getElementById('summary-ratio');
  const summaryCounts = document.getElementById('summary-counts');
  const summaryVerdict = document.getElementById('summary-verdict');

  const subjectForm = document.getElementById('subject-form');
  const editSubjectId = document.getElementById('edit-subject-id');
  const subjectNameInput = document.getElementById('subject-name-input');
  const subjectHeldInput = document.getElementById('subject-held-input');
  const subjectAttendedInput = document.getElementById('subject-attended-input');
  const subjectSubmitBtn = document.getElementById('subject-submit-btn');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');
  const subjectFormError = document.getElementById('subject-form-error');

  const subjectsEmpty = document.getElementById('subjects-empty');
  const subjectsList = document.getElementById('subjects-list');

  function parseWholeNumber(raw) {
    const trimmed = String(raw ?? '').trim();
    if (trimmed === '') return { empty: true, valid: true, value: null };
    if (!/^\d+$/.test(trimmed)) return { empty: false, valid: false, value: null };
    const value = Number(trimmed);
    if (!Number.isSafeInteger(value)) return { empty: false, valid: false, value: null };
    return { empty: false, valid: true, value };
  }

  function validateAttendancePair(heldRaw, attendedRaw, { requireValues = false } = {}) {
    const held = parseWholeNumber(heldRaw);
    const attended = parseWholeNumber(attendedRaw);

    if (!held.valid || !attended.valid) {
      return {
        ok: false,
        heldInvalid: !held.valid,
        attendedInvalid: !attended.valid,
        message: 'Please enter whole numbers only (0 or greater).',
      };
    }

    if (requireValues && (held.empty || attended.empty)) {
      return {
        ok: false,
        heldInvalid: held.empty,
        attendedInvalid: attended.empty,
        message: 'Please enter both total classes held and classes attended.',
      };
    }

    if (held.empty && attended.empty) {
      return { ok: true, empty: true, held: null, attended: null };
    }

    if (held.empty || attended.empty) {
      return { ok: true, incomplete: true, held: held.value, attended: attended.value };
    }

    if (attended.value > held.value) {
      return {
        ok: false,
        heldInvalid: false,
        attendedInvalid: true,
        message: `Classes attended (${attended.value}) cannot be more than total classes held (${held.value}).`,
      };
    }

    return { ok: true, held: held.value, attended: attended.value };
  }


  // Safe bunks:    floor((100 * A - p * H) / p)
  // To recover:    ceil((p * H - 100 * A) / (100 - p))

  function calculateAttendance(attended, held, target = targetPercent) {
    if (held === 0) {
      return {
        status: 'idle',
        percentage: 0,
        safeBunks: 0,
        mustAttend: 0,
        nextIfBunk: 0,
        pctAfterBunks: 0,
        pctAfterRecover: 0,
      };
    }

    const lhs = 100 * attended;
    const rhs = target * held;
    const percentage = (attended / held) * 100;
    const nextIfBunk = (attended / (held + 1)) * 100;

    if (lhs >= rhs) {
      const safeBunks = Math.floor((lhs - rhs) / target);
      const pctAfterBunks = (attended / (held + safeBunks)) * 100;
      const pctOneMoreBunk = (attended / (held + safeBunks + 1)) * 100;

      return {
        status: safeBunks > 0 ? 'safe' : 'edge',
        percentage,
        safeBunks,
        mustAttend: 0,
        nextIfBunk,
        pctAfterBunks,
        pctOneMoreBunk,
      };
    }

    const deficit = rhs - lhs;
    const denom = 100 - target;
    // Exact integer ceiling division: ceil(deficit / denom)
    const mustAttend = Math.floor((deficit + denom - 1) / denom);
    const pctAfterRecover = ((attended + mustAttend) / (held + mustAttend)) * 100;

    return {
      status: 'danger',
      percentage,
      safeBunks: 0,
      mustAttend,
      nextIfBunk,
      pctAfterRecover,
    };
  }

  function formatPercent(value) {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
  }

  function formatPercentExact(value) {
    return `${value.toFixed(2)}%`;
  }

  function pluralizeClasses(count) {
    return count === 1 ? '1 class' : `${count} classes`;
  }

  function formatDelta(pct, target = targetPercent) {
    const diff = pct - target;
    const abs = Math.abs(diff);
    if (abs < 0.005) return `right at ${target}%`;
    return `${diff > 0 ? '+' : '−'}${abs.toFixed(1)}% vs ${target}%`;
  }

  function shortVerdictText(stats, target = targetPercent) {
    if (stats.status === 'idle') return 'No classes held yet.';
    if (stats.status === 'safe') {
      return `Can safely bunk ${pluralizeClasses(stats.safeBunks)}`;
    }
    if (stats.status === 'edge') {
      return `Can't skip any — next bunk drops to ${formatPercentExact(stats.nextIfBunk)}`;
    }
    return `Attend next ${pluralizeClasses(stats.mustAttend)} to reach ${target}%`;
  }


  function loadTarget() {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY_TARGET));
      if (Number.isInteger(saved) && saved >= 1 && saved <= 99) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 75;
  }

  function saveTarget(val) {
    try {
      localStorage.setItem(STORAGE_KEY_TARGET, String(val));
    } catch {

    }
  }

  function loadSubjects() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SUBJECTS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          typeof s.name === 'string' &&
          Number.isInteger(s.held) &&
          Number.isInteger(s.attended) &&
          s.held >= 0 &&
          s.attended >= 0 &&
          s.attended <= s.held
      );
    } catch {
      return [];
    }
  }

  function saveSubjects() {
    try {
      localStorage.setItem(STORAGE_KEY_SUBJECTS, JSON.stringify(subjects));
    } catch {
    }
  }

  function createId() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `subj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }


  function syncTargetUI() {
    targetInput.value = String(targetPercent);
    targetInput.classList.remove('is-invalid');
    targetInput.setAttribute('aria-invalid', 'false');

    targetPills.forEach((pill) => {
      const isMatch = Number(pill.dataset.target) === targetPercent;
      pill.classList.toggle('is-active', isMatch);
      pill.setAttribute('aria-pressed', String(isMatch));
    });

    meterMarker.style.left = `${targetPercent}%`;
    meterMarkerLabel.textContent = `${targetPercent}%`;
  }

  function setTarget(newTarget) {
    targetPercent = newTarget;
    saveTarget(targetPercent);
    syncTargetUI();
    updateQuickCalculator();
    renderSubjects();
  }

  targetPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      setTarget(Number(pill.dataset.target));
    });
  });

  targetInput.addEventListener('input', () => {
    const parsed = parseWholeNumber(targetInput.value);
    if (!parsed.valid || parsed.empty || parsed.value < 1 || parsed.value > 99) {
      targetInput.classList.add('is-invalid');
      targetInput.setAttribute('aria-invalid', 'true');
      return;
    }
    targetInput.classList.remove('is-invalid');
    targetInput.setAttribute('aria-invalid', 'false');
    targetPercent = parsed.value;
    saveTarget(targetPercent);

    targetPills.forEach((pill) => {
      const isMatch = Number(pill.dataset.target) === targetPercent;
      pill.classList.toggle('is-active', isMatch);
      pill.setAttribute('aria-pressed', String(isMatch));
    });

    meterMarker.style.left = `${targetPercent}%`;
    meterMarkerLabel.textContent = `${targetPercent}%`;
    updateQuickCalculator();
    renderSubjects();
  });

  targetInput.addEventListener('blur', () => {
    syncTargetUI();
  });

  function setErrorBanner(el, message) {
    if (!message) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.hidden = false;
      el.textContent = message;
    }
  }

  function setFieldValidity(input, isInvalid) {
    input.classList.toggle('is-invalid', isInvalid);
    input.setAttribute('aria-invalid', String(isInvalid));
  }

  function setIdleResultPanel(badgeText, headline, detail) {
    resultPanel.className = 'result-panel state-idle';
    statusBadge.className = 'status-badge badge-idle';
    statusBadge.textContent = badgeText;
    ratioDisplay.textContent = '— / —';
    percentageDisplay.textContent = '—';
    percentageDelta.textContent = '';
    meterFill.style.width = '0%';
    meterProgressbar.setAttribute('aria-valuenow', '0');
    verdictHeadline.textContent = headline;
    verdictDetail.textContent = detail;
  }

  function updateQuickCalculator() {
    const check = validateAttendancePair(heldInput.value, attendedInput.value);

    if (!check.ok) {
      setFieldValidity(heldInput, check.heldInvalid);
      setFieldValidity(attendedInput, check.attendedInvalid);
      setErrorBanner(calcError, check.message);
      simAttendBtn.disabled = true;
      simBunkBtn.disabled = true;
      saveToSubjectsBtn.disabled = true;
      setIdleResultPanel(
        'Invalid input',
        'Fix the numbers to calculate.',
        check.message
      );
      return;
    }

    setFieldValidity(heldInput, false);
    setFieldValidity(attendedInput, false);
    setErrorBanner(calcError, '');
    simAttendBtn.disabled = false;
    simBunkBtn.disabled = false;

    if (check.empty) {
      saveToSubjectsBtn.disabled = true;
      setIdleResultPanel(
        'Waiting for input',
        'Enter your classes to see where you stand.',
        "We'll calculate the exact number of classes you can safely skip—or must attend in a row."
      );
      return;
    }

    if (check.incomplete) {
      simAttendBtn.disabled = true;
      simBunkBtn.disabled = true;
      saveToSubjectsBtn.disabled = true;
      setIdleResultPanel(
        'Keep typing',
        'Enter both fields to calculate.',
        'Fill in total classes held and classes attended.'
      );
      return;
    }

    saveToSubjectsBtn.disabled = false;
    const { held, attended } = check;
    const stats = calculateAttendance(attended, held, targetPercent);

    ratioDisplay.textContent = `${attended} / ${held}`;

    if (stats.status === 'idle') {
      resultPanel.className = 'result-panel state-idle';
      statusBadge.className = 'status-badge badge-idle';
      statusBadge.textContent = 'No classes yet';
      percentageDisplay.textContent = '—';
      percentageDelta.textContent = '';
      meterFill.style.width = '0%';
      meterProgressbar.setAttribute('aria-valuenow', '0');
      verdictHeadline.textContent = 'No classes held yet.';
      verdictDetail.textContent =
        'Tap "+1 Attend" or "+1 Bunk" above once your first class happens.';
      return;
    }

    const clampedWidth = Math.max(0, Math.min(100, stats.percentage));
    percentageDisplay.textContent = formatPercent(stats.percentage);
    percentageDelta.textContent = formatDelta(stats.percentage, targetPercent);
    meterFill.style.width = `${clampedWidth.toFixed(2)}%`;
    meterProgressbar.setAttribute('aria-valuenow', String(Math.round(clampedWidth)));

    if (stats.status === 'safe') {
      resultPanel.className = 'result-panel state-safe';
      statusBadge.className = 'status-badge badge-safe';
      statusBadge.textContent = 'Safe to bunk';
      verdictHeadline.textContent = `You can safely skip ${pluralizeClasses(stats.safeBunks)}.`;
      verdictDetail.textContent =
        `Skipping ${stats.safeBunks} leaves you at ${formatPercentExact(stats.pctAfterBunks)} ` +
        `(${attended}/${held + stats.safeBunks}). Skipping one more drops you to ${formatPercentExact(stats.pctOneMoreBunk)}.`;
    } else if (stats.status === 'edge') {
      resultPanel.className = 'result-panel state-edge';
      statusBadge.className = 'status-badge badge-edge';
      statusBadge.textContent = 'On the edge';
      const atExact = 100 * attended === targetPercent * held;
      verdictHeadline.textContent = atExact
        ? `Right at ${targetPercent}% — you can't skip the next class.`
        : `Above ${targetPercent}%, but no safe bunks left.`;
      verdictDetail.textContent =
        `Skipping the next class drops your attendance to ${formatPercentExact(stats.nextIfBunk)} ` +
        `(${attended}/${held + 1}). Attend to build a buffer.`;
    } else {
      resultPanel.className = 'result-panel state-danger';
      statusBadge.className = 'status-badge badge-danger';
      statusBadge.textContent = 'Recovery needed';
      verdictHeadline.textContent =
        `Attend the next ${pluralizeClasses(stats.mustAttend)} in a row.`;
      verdictDetail.textContent =
        `That brings you to ${formatPercentExact(stats.pctAfterRecover)} ` +
        `(${attended + stats.mustAttend}/${held + stats.mustAttend}) — back above ${targetPercent}%.`;
    }
  }

  heldInput.addEventListener('input', updateQuickCalculator);
  attendedInput.addEventListener('input', updateQuickCalculator);

  function simulateQuickClass(didAttend) {
    const check = validateAttendancePair(heldInput.value, attendedInput.value);
    if (!check.ok) return;

    const currentHeld = check.held ?? 0;
    const currentAttended = check.attended ?? 0;

    if (currentAttended > currentHeld) return;

    heldInput.value = String(currentHeld + 1);
    attendedInput.value = String(currentAttended + (didAttend ? 1 : 0));
    updateQuickCalculator();
  }

  simAttendBtn.addEventListener('click', () => simulateQuickClass(true));
  simBunkBtn.addEventListener('click', () => simulateQuickClass(false));

  resetCalcBtn.addEventListener('click', () => {
    heldInput.value = '';
    attendedInput.value = '';
    quickSubjectName.value = '';
    updateQuickCalculator();
    heldInput.focus();
  });

  saveToSubjectsBtn.addEventListener('click', () => {
    const check = validateAttendancePair(heldInput.value, attendedInput.value, {
      requireValues: true,
    });
    if (!check.ok) {
      setErrorBanner(calcError, check.message);
      return;
    }

    const name = quickSubjectName.value.trim();
    if (!name) {
      setErrorBanner(calcError, 'Enter a subject name before saving.');
      quickSubjectName.focus();
      return;
    }

    subjects.unshift({
      id: createId(),
      name,
      held: check.held,
      attended: check.attended,
    });
    saveSubjects();
    quickSubjectName.value = '';
    setErrorBanner(calcError, '');
    renderSubjects();
  });

  quickSubjectName.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !saveToSubjectsBtn.disabled) {
      event.preventDefault();
      saveToSubjectsBtn.click();
    }
  });
  

  function resetSubjectForm() {
    editSubjectId.value = '';
    subjectNameInput.value = '';
    subjectHeldInput.value = '';
    subjectAttendedInput.value = '';
    subjectSubmitBtn.textContent = 'Add Subject';
    cancelEditBtn.hidden = true;
    setFieldValidity(subjectNameInput, false);
    setFieldValidity(subjectHeldInput, false);
    setFieldValidity(subjectAttendedInput, false);
    setErrorBanner(subjectFormError, '');
  }

  function startEditSubject(subject) {
    editSubjectId.value = subject.id;
    subjectNameInput.value = subject.name;
    subjectHeldInput.value = String(subject.held);
    subjectAttendedInput.value = String(subject.attended);
    subjectSubmitBtn.textContent = 'Update Subject';
    cancelEditBtn.hidden = false;
    setErrorBanner(subjectFormError, '');
    setFieldValidity(subjectNameInput, false);
    setFieldValidity(subjectHeldInput, false);
    setFieldValidity(subjectAttendedInput, false);
    subjectNameInput.focus();
    subjectForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  cancelEditBtn.addEventListener('click', resetSubjectForm);

  subjectForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const name = subjectNameInput.value.trim();
    const check = validateAttendancePair(
      subjectHeldInput.value,
      subjectAttendedInput.value,
      { requireValues: true }
    );

    if (!name) {
      setFieldValidity(subjectNameInput, true);
      setErrorBanner(subjectFormError, 'Please enter a subject name.');
      subjectNameInput.focus();
      return;
    }
    setFieldValidity(subjectNameInput, false);

    if (!check.ok) {
      setFieldValidity(subjectHeldInput, check.heldInvalid);
      setFieldValidity(subjectAttendedInput, check.attendedInvalid);
      setErrorBanner(subjectFormError, check.message);
      return;
    }

    setFieldValidity(subjectHeldInput, false);
    setFieldValidity(subjectAttendedInput, false);
    setErrorBanner(subjectFormError, '');

    const editingId = editSubjectId.value;
    if (editingId) {
      const target = subjects.find((s) => s.id === editingId);
      if (target) {
        target.name = name;
        target.held = check.held;
        target.attended = check.attended;
      }
    } else {
      subjects.unshift({
        id: createId(),
        name,
        held: check.held,
        attended: check.attended,
      });
    }

    saveSubjects();
    resetSubjectForm();
    renderSubjects();
  });

  // Clear inline validation styling when editing subject fields
  [subjectNameInput, subjectHeldInput, subjectAttendedInput].forEach((input) => {
    input.addEventListener('input', () => {
      if (!subjectFormError.hidden) {
        setFieldValidity(input, false);
        setErrorBanner(subjectFormError, '');
      }
    });
  });

  loadSamplesBtn.addEventListener('click', () => {
    SAMPLE_SUBJECTS.forEach((sample) => {
      subjects.push({ id: createId(), ...sample });
    });
    saveSubjects();
    renderSubjects();
  });

  clearSubjectsBtn.addEventListener('click', () => {
    subjects = [];
    saveSubjects();
    resetSubjectForm();
    renderSubjects();
  });

  function renderSummary() {
    if (subjects.length === 0) {
      summaryStrip.hidden = true;
      return;
    }

    let totalHeld = 0;
    let totalAttended = 0;
    let safeCount = 0;
    let dangerCount = 0;

    for (const s of subjects) {
      totalHeld += s.held;
      totalAttended += s.attended;
      const stats = calculateAttendance(s.attended, s.held, targetPercent);
      if (stats.status === 'safe' || stats.status === 'edge') safeCount += 1;
      if (stats.status === 'danger') dangerCount += 1;
    }

    const overall = calculateAttendance(totalAttended, totalHeld, targetPercent);
    summaryStrip.hidden = false;
    summaryPercent.textContent =
      overall.status === 'idle' ? '—' : formatPercent(overall.percentage);
    summaryRatio.textContent = `${totalAttended} / ${totalHeld}`;

    const parts = [];
    if (safeCount > 0) parts.push(`${safeCount} safe`);
    if (dangerCount > 0) parts.push(`${dangerCount} low`);
    summaryCounts.textContent = parts.length > 0 ? parts.join(' · ') : `${subjects.length} new`;
    summaryVerdict.textContent = shortVerdictText(overall, targetPercent);
  }

  function createSubjectCard(subject) {
    const stats = calculateAttendance(subject.attended, subject.held, targetPercent);
    const card = document.createElement('article');
    card.className = `subject-card state-${stats.status}`;

    const top = document.createElement('div');
    top.className = 'subject-top';

    const titleWrap = document.createElement('div');
    const nameEl = document.createElement('h3');
    nameEl.className = 'subject-name';
    nameEl.textContent = subject.name;

    const ratioEl = document.createElement('div');
    ratioEl.className = 'subject-ratio';
    ratioEl.textContent = `${subject.attended} / ${subject.held} classes`;
    titleWrap.append(nameEl, ratioEl);

    const pctBlock = document.createElement('div');
    pctBlock.className = 'subject-pct-block';
    const pctEl = document.createElement('div');
    pctEl.className = 'subject-pct';
    pctEl.textContent = stats.status === 'idle' ? '—' : formatPercent(stats.percentage);

    const badge = document.createElement('span');
    const badgeLabels = {
      idle: 'New',
      safe: 'Safe',
      edge: 'Edge',
      danger: 'Low',
    };
    badge.className = `status-badge badge-${stats.status}`;
    badge.textContent = badgeLabels[stats.status];
    badge.style.marginTop = '4px';
    pctBlock.append(pctEl, badge);

    top.append(titleWrap, pctBlock);

    // Progress meter
    const meter = document.createElement('div');
    meter.className = 'subject-meter';
    const track = document.createElement('div');
    track.className = 'meter-track';
    const fill = document.createElement('div');
    fill.className = 'meter-fill';
    fill.style.width = `${Math.max(0, Math.min(100, stats.percentage)).toFixed(2)}%`;
    const marker = document.createElement('div');
    marker.className = 'meter-marker';
    marker.style.left = `${targetPercent}%`;
    marker.title = `Target: ${targetPercent}%`;
    track.append(fill, marker);
    meter.append(track);

    const verdict = document.createElement('p');
    verdict.className = 'subject-verdict';
    verdict.textContent = shortVerdictText(stats, targetPercent);

    const actions = document.createElement('div');
    actions.className = 'subject-actions';

    const logBtns = document.createElement('div');
    logBtns.className = 'subject-log-btns';

    const attendBtn = document.createElement('button');
    attendBtn.type = 'button';
    attendBtn.className = 'btn btn-soft btn-xs btn-attend';
    attendBtn.textContent = '+ Attend';
    attendBtn.setAttribute('aria-label', `Log attended class for ${subject.name}`);
    attendBtn.addEventListener('click', () => {
      subject.held += 1;
      subject.attended += 1;
      saveSubjects();
      renderSubjects();
    });

    const bunkBtn = document.createElement('button');
    bunkBtn.type = 'button';
    bunkBtn.className = 'btn btn-soft btn-xs btn-bunk';
    bunkBtn.textContent = '+ Bunk';
    bunkBtn.setAttribute('aria-label', `Log skipped class for ${subject.name}`);
    bunkBtn.addEventListener('click', () => {
      subject.held += 1;
      saveSubjects();
      renderSubjects();
    });

    logBtns.append(attendBtn, bunkBtn);

    const manageBtns = document.createElement('div');
    manageBtns.className = 'subject-manage-btns';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn-xs';
    editBtn.textContent = 'Edit';
    editBtn.setAttribute('aria-label', `Edit ${subject.name}`);
    editBtn.addEventListener('click', () => startEditSubject(subject));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-ghost btn-xs btn-danger-ghost';
    deleteBtn.textContent = 'Delete';
    deleteBtn.setAttribute('aria-label', `Delete ${subject.name}`);
    deleteBtn.addEventListener('click', () => {
      subjects = subjects.filter((s) => s.id !== subject.id);
      if (editSubjectId.value === subject.id) {
        resetSubjectForm();
      }
      saveSubjects();
      renderSubjects();
    });

    manageBtns.append(editBtn, deleteBtn);
    actions.append(logBtns, manageBtns);

    card.append(top, meter, verdict, actions);
    return card;
  }

  function renderSubjects() {
    const hasSubjects = subjects.length > 0;
    subjectsEmpty.hidden = hasSubjects;
    loadSamplesBtn.hidden = hasSubjects;
    clearSubjectsBtn.hidden = !hasSubjects;

    renderSummary();

    const fragment = document.createDocumentFragment();
    for (const subject of subjects) {
      fragment.appendChild(createSubjectCard(subject));
    }
    subjectsList.replaceChildren(fragment);
  }


  // Initial Render
  syncTargetUI();
  updateQuickCalculator();
  renderSubjects();
})();
