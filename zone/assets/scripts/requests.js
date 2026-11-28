const CONFIG = window.PRAYER_CONFIG;
const FORM_TYPE = CONFIG.formType;
const BASE_PATH = CONFIG.basePath;

// Number of columns in the table, used for the "no records" message row
const COLUMN_COUNT = FORM_TYPE === 'hpc' ? 9 : 5;

// Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyAaQdWKBdtqqe3pu9XDdPoFuvcEm2YG_wA",
    authDomain: "melam-rahul.firebaseapp.com",
    projectId: "melam-rahul",
    storageBucket: "melam-rahul.appspot.com",
    messagingSenderId: "742315739002",
    appId: "1:742315739002:web:329ea957fa38f66ab078c3",
    measurementId: "G-SCNKZYJ3TT"
};

// Each group shown on the page: Firebase group name -> table body id
const GROUPS = [
    { key: "students", bodyId: "studentsBody", label: "students" },
    { key: "graduates", bodyId: "graduatesBody", label: "graduates/staff" }
];

let db = null;
try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.database();
} catch (e) {
    console.error("Firebase could not load", e);
}

// ---------- URL parameters (base64 encoded, same as the index page) ----------
function decodeParameter(param) {
    try {
        return atob(param);
    } catch (e) {
        return null;
    }
}

function getQueryParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        year: params.get('utm') ? decodeParameter(params.get('utm')) : null,
        month: params.get('auth') ? decodeParameter(params.get('auth')) : null
    };
}

const { year, month } = getQueryParams();
document.getElementById('mnth').textContent = month || '';
document.getElementById('yr').textContent = year || '';

// ---------- Helpers ----------
function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

// Firebase returns lists as objects or arrays; handle both
function list(value) {
    return value ? Object.values(value) : [];
}

function pointsHTML(points) {
    return list(points).map(p => `<li>${esc(p)}</li>`).join('');
}

function showError(message) {
    const box = document.getElementById('error-message');
    box.textContent = message;
    box.style.display = 'block';
}

function showLoader(show) {
    document.getElementById('loaderContainer').style.display = show ? 'block' : 'none';
}

// ---------- Rows ----------
// Dilsukhnagar: name (with course & branch for students), praising, prayer
function dsnrRowHTML(groupKey, entry, number) {
    return `
        <tr class="request-row" data-group="${groupKey}" data-id="${esc(entry.id)}">
            <td class="col-chk"><input type="checkbox" class="row-check" data-group="${groupKey}" data-id="${esc(entry.id)}"></td>
            <td class="text-center">${number}</td>
            <td>
                <strong>${esc(entry.name)}</strong>
                ${entry.sub ? `<br><small>${esc(entry.sub)}</small>` : ''}
            </td>
            <td><ul>${pointsHTML(entry.praising)}</ul></td>
            <td><ul>${pointsHTML(entry.prayer)}</ul></td>
        </tr>`;
}

// HPC: name, local zone, pioneering area, HPC and personal points
function hpcRowHTML(groupKey, id, d, number) {
    const hpc = d.hpc || {};
    const personal = d.personal || {};
    return `
        <tr class="request-row" data-group="${groupKey}" data-id="${esc(id)}">
            <td class="col-chk"><input type="checkbox" class="row-check" data-group="${groupKey}" data-id="${esc(id)}"></td>
            <td class="text-center">${number}</td>
            <td><strong>${esc(d.name)}</strong></td>
            <td>${esc(d.localZone)}</td>
            <td>${esc(d.pioneeringArea)}</td>
            <td><ul>${pointsHTML(hpc.praising)}</ul></td>
            <td><ul>${pointsHTML(hpc.prayer)}</ul></td>
            <td><ul>${pointsHTML(personal.praising)}</ul></td>
            <td><ul>${pointsHTML(personal.prayer)}</ul></td>
        </tr>`;
}

// Dilsukhnagar stores each record in several places; join them into one list
function dsnrEntries(val) {
    const details = val.details || {};
    const praisingAll = val.PraisingPoints || {};
    const prayerAll = val.PrayerPoints || {};

    return Object.entries(details).map(([id, d]) => ({
        id: id,
        name: d.name,
        sub: d.classAndBranch || '',
        praising: (praisingAll[id] || {}).points,
        prayer: (prayerAll[id] || {}).points
    }));
}

// ---------- Load both tables ----------
async function loadGroup(group) {
    const body = document.getElementById(group.bodyId);
    const section = body.closest('.section-block');
    const snapshot = await db.ref(`${BASE_PATH}/${year}/${month}/${group.key}`).once('value');
    const val = snapshot.val() || {};

    let html = '';
    let count = 0;

    if (FORM_TYPE === 'dsnr') {
        const rows = dsnrEntries(val);
        count = rows.length;
        html = rows.map((e, i) => dsnrRowHTML(group.key, e, i + 1)).join('');
    } else {
        const rows = Object.entries(val);
        count = rows.length;
        html = rows.map(([id, d], i) => hpcRowHTML(group.key, id, d, i + 1)).join('');
    }

    // Empty section: on print, show "No submissions" instead of the table
    if (count === 0) {
        section.classList.add('is-empty');
        body.innerHTML = `<tr><td colspan="${COLUMN_COUNT}" class="text-center">No ${group.label} found for this month.</td></tr>`;
        return;
    }

    section.classList.remove('is-empty');
    body.innerHTML = html;
}

async function retrieveData() {
    if (!db) {
        showError('Could not connect to the database. Please check your internet connection and reload.');
        return;
    }

    showLoader(true);
    try {
        await Promise.all(GROUPS.map(loadGroup));
    } catch (error) {
        console.error('Error retrieving requests:', error);
        showError('Error retrieving requests.');
    } finally {
        showLoader(false);
    }
}

// ---------- Selection mode (long press, then bulk delete) ----------
const LONG_PRESS_MS = 600;
let pressTimer = null;

function setSelectionMode(on) {
    document.getElementById('mainArea').classList.toggle('selection-mode', on);
    document.getElementById('bulkDelete').style.display = on ? 'inline-block' : 'none';
    document.getElementById('cancelSelection').style.display = on ? 'inline-block' : 'none';
    document.getElementById('selectAllBtn').style.display = on ? 'inline-block' : 'none';
    document.getElementById('modeHint').textContent = on
        ? 'Tick the requests you want to delete.'
        : 'Long-press a row to select requests for deletion.';
    if (!on) {
        document.querySelectorAll('.row-check').forEach(cb => cb.checked = false);
        document.querySelectorAll('tr.selected').forEach(tr => tr.classList.remove('selected'));
    }
}

function startPress(event) {
    const row = event.target.closest('tr.request-row');
    if (!row) return;
    cancelPress();
    pressTimer = setTimeout(() => {
        setSelectionMode(true);
        const cb = row.querySelector('.row-check');
        if (cb) {
            cb.checked = true;
            row.classList.add('selected');
        }
    }, LONG_PRESS_MS);
}

function cancelPress() {
    clearTimeout(pressTimer);
}

const mainArea = document.getElementById('mainArea');
mainArea.addEventListener('mousedown', startPress);
mainArea.addEventListener('touchstart', startPress, { passive: true });
mainArea.addEventListener('mouseup', cancelPress);
mainArea.addEventListener('mouseleave', cancelPress);
mainArea.addEventListener('touchend', cancelPress);
mainArea.addEventListener('touchmove', cancelPress, { passive: true });
mainArea.addEventListener('contextmenu', e => e.preventDefault());

mainArea.addEventListener('change', function (event) {
    if (event.target.classList.contains('row-check')) {
        event.target.closest('tr').classList.toggle('selected', event.target.checked);
    }
});

// Select All toggles every checkbox on the page
document.getElementById('selectAllBtn').addEventListener('click', function () {
    const boxes = document.querySelectorAll('.row-check');
    const allChecked = Array.from(boxes).every(cb => cb.checked);
    boxes.forEach(cb => {
        cb.checked = !allChecked;
        cb.closest('tr').classList.toggle('selected', !allChecked);
    });
});

document.getElementById('cancelSelection').addEventListener('click', () => setSelectionMode(false));

// ---------- Bulk delete (works across both tables) ----------
// Dilsukhnagar records are removed from details, PraisingPoints and PrayerPoints
function pathsToRemove(groupKey, id) {
    const root = `${BASE_PATH}/${year}/${month}/${groupKey}`;
    if (FORM_TYPE === 'dsnr') {
        return [`${root}/details/${id}`, `${root}/PraisingPoints/${id}`, `${root}/PrayerPoints/${id}`];
    }
    return [`${root}/${id}`];
}

async function handleBulkDelete() {
    const selected = Array.from(document.querySelectorAll('.row-check:checked'));
    if (selected.length === 0) {
        alert('Please select at least one request to delete.');
        return;
    }
    if (!confirm(`Are you sure you want to delete ${selected.length} selected request(s)? This action cannot be undone.`)) {
        return;
    }

    showLoader(true);
    try {
        const removals = selected.flatMap(cb =>
            pathsToRemove(cb.dataset.group, cb.dataset.id).map(path => db.ref(path).remove())
        );
        await Promise.all(removals);
        alert('Selected request(s) deleted successfully.');
        window.location.reload();
    } catch (error) {
        console.error('Error deleting selected requests:', error);
        alert('An error occurred while deleting. Please try again.');
        showLoader(false);
    }
}

document.getElementById('bulkDelete').addEventListener('click', handleBulkDelete);

// ---------- Start ----------
document.addEventListener('DOMContentLoaded', () => {
    if (year && month) {
        retrieveData();
    } else {
        showError('Year and month parameters are required.');
    }
});

// ---------- Print pagination ----------
// Before printing, estimate where page breaks fall. If a section would start
// with only 1 or 2 rows on a page, move the whole section to the next page.

// Usable page size after the 8mm margins, for the orientation set in PRAYER_CONFIG
const PAGE = CONFIG.orientation === 'landscape'
    ? { widthMm: 281, heightMm: 194 }   // A4 landscape (297 x 210mm)
    : { widthMm: 194, heightMm: 281 };  // A4 portrait (210 x 297mm)

const PRINT = {
    pageHeightPx: PAGE.heightMm * 96 / 25.4,
    sectionGapPx: 12,               // matches .section-block margin-bottom in print
    emptySectionPx: 30,             // rough height of the "No submissions" line
    maxOrphanRows: 2                // 1 or 2 rows alone on a page triggers a move
};

// Applied only while measuring, so the layout matches the print layout
const PRINT_MEASURE_CSS = `
    .page-wrap { max-width: 100%; margin: 0; padding: 0; }
    #mainArea { width: ${PAGE.widthMm}mm; }
    body { font-size: 8pt; line-height: 1.2; }
    .print-only { display: block; text-align: center; margin-bottom: 6px; }
    .print-only img { width: 40px; height: 40px; display: block; margin: 0 auto 4px; }
    .print-only h2 { margin: 0; font-size: 15pt; }
    .section-heading { font-size: 14pt; }
    .section-sub { font-size: 10pt; }
    .section-head { margin: 8px 0 12px; padding: 4px 0 4px 8px; }
    table.hpc-table { min-width: 0; font-size: 8.5pt; }
    table.hpc-table th, table.hpc-table td { padding: .5rem; }
    table.hpc-table ul { padding-left: 1rem; margin: 0; }
    table.hpc-table li { margin-bottom: 0; }
`;

function outerHeight(el) {
    if (!el) return 0;
    const cs = getComputedStyle(el);
    return el.getBoundingClientRect().height
        + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
}

// Lay out one section starting at the given page position.
// Returns the new position and how many rows landed on the section's first page.
function layoutSection(section, start) {
    const s = { ...start };
    const headEl = section.querySelector('.section-head');
    const theadEl = section.querySelector('thead');
    const rows = Array.from(section.querySelectorAll('tbody tr'));
    const rowHeights = rows.map(r => r.getBoundingClientRect().height);
    const headH = outerHeight(headEl);
    const theadH = outerHeight(theadEl);

    // Keep the heading with its header row and first row
    const firstRowH = rowHeights[0] || 0;
    if (s.y > 0 && s.y + headH + theadH + firstRowH > PRINT.pageHeightPx) {
        s.page++;
        s.y = 0;
    }

    const startPage = s.page;
    s.y += headH + theadH;

    if (rows.length === 0) {
        s.y += PRINT.emptySectionPx;
    }

    let rowsOnStartPage = 0;
    rowHeights.forEach(h => {
        if (s.y + h > PRINT.pageHeightPx) {
            // Row moves whole to the next page, and the table header repeats
            s.page++;
            s.y = theadH;
        }
        s.y += h;
        if (s.page === startPage) rowsOnStartPage++;
    });

    s.y += PRINT.sectionGapPx;
    return { state: s, rowsOnStartPage, total: rows.length };
}

// Walk through all sections in order and decide which ones start a new page
function planPrint(sections, headerH) {
    let state = { page: 1, y: headerH };
    const forced = [];

    sections.forEach(section => {
        let result = layoutSection(section, state);
        const orphaned = result.total > result.rowsOnStartPage
            && result.rowsOnStartPage <= PRINT.maxOrphanRows;

        if (orphaned && state.y > 0) {
            // Too few rows on this page: start the section on the next page
            const fresh = { page: state.page + 1, y: 0 };
            result = layoutSection(section, fresh);
            forced.push(section);
        }

        state = result.state;
    });

    return forced;
}

let printStyleEl = null;

function beforePrint() {
    // Temporarily apply print-like styles so the measurements match the printout
    printStyleEl = document.createElement('style');
    printStyleEl.textContent = PRINT_MEASURE_CSS;
    document.head.appendChild(printStyleEl);

    const sections = Array.from(document.querySelectorAll('#mainArea .section-block'));
    sections.forEach(s => s.classList.remove('new-page'));

    const printHeader = document.querySelector('.print-only');
    const forced = planPrint(sections, outerHeight(printHeader));
    forced.forEach(s => s.classList.add('new-page'));

    // Remove the measuring styles so the real print uses requests.css
    printStyleEl.remove();
    printStyleEl = null;
}

function afterPrint() {
    document.querySelectorAll('#mainArea .section-block.new-page')
        .forEach(s => s.classList.remove('new-page'));
}

window.addEventListener('beforeprint', beforePrint);
window.addEventListener('afterprint', afterPrint);