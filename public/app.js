/**
 * ELMS Frontend - Complete Version
 */

const API = '/api';
let user = null;

// Init
document.addEventListener('DOMContentLoaded', async () => {
    await checkSession();
    setupEventListeners();
    loadManagers(); // For signup form
});

// Check session
async function checkSession() {
    try {
        const res = await fetch(`${API}/me`);
        if (res.ok) {
            const data = await res.json();
            user = data.user;
            showApp();
        }
    } catch (e) { }
}

// Event Listeners
function setupEventListeners() {
    // Auth tabs
    document.querySelectorAll('.auth-tab').forEach(tab => {
        tab.addEventListener('click', () => switchAuthMode(tab.dataset.mode));
    });

    // Login
    document.getElementById('login-form').addEventListener('submit', handleLogin);

    // Signup
    document.getElementById('signup-form').addEventListener('submit', handleSignup);

    // Logout
    document.getElementById('logout').addEventListener('click', handleLogout);

    // Navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Leave form
    document.getElementById('leave-form').addEventListener('submit', handleLeaveSubmit);

    // Auto-calculate days
    document.getElementById('start-date').addEventListener('change', calcDays);
    document.getElementById('end-date').addEventListener('change', calcDays);
}

// ============ AUTH ============

function switchAuthMode(mode) {
    document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`.auth-tab[data-mode="${mode}"]`).classList.add('active');

    if (mode === 'login') {
        document.getElementById('login-form').classList.remove('hidden');
        document.getElementById('signup-form').classList.add('hidden');
    } else {
        document.getElementById('login-form').classList.add('hidden');
        document.getElementById('signup-form').classList.remove('hidden');
    }

    document.getElementById('auth-error').textContent = '';
}

async function loadManagers() {
    try {
        const res = await fetch(`${API}/managers`);
        const managers = await res.json();

        const select = document.getElementById('signup-manager');
        select.innerHTML = '<option value="">Select Your Manager</option>' +
            managers.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    } catch (e) { }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    try {
        const res = await fetch(`${API}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await res.json();

        if (!res.ok) {
            document.getElementById('auth-error').textContent = data.error;
            return;
        }

        user = data.user;
        showApp();
    } catch (e) {
        document.getElementById('auth-error').textContent = 'Connection error';
    }
}

async function handleSignup(e) {
    e.preventDefault();

    const name = document.getElementById('signup-name').value;
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    const manager_id = document.getElementById('signup-manager').value;

    if (!manager_id) {
        document.getElementById('auth-error').textContent = 'Please select a manager';
        return;
    }

    try {
        const res = await fetch(`${API}/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password, manager_id: parseInt(manager_id) })
        });

        const data = await res.json();

        if (!res.ok) {
            document.getElementById('auth-error').textContent = data.error;
            return;
        }

        user = data.user;
        showApp();
    } catch (e) {
        document.getElementById('auth-error').textContent = 'Connection error';
    }
}

async function handleLogout() {
    await fetch(`${API}/logout`, { method: 'POST' });
    user = null;
    document.getElementById('auth').classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
    document.getElementById('login-form').reset();
    document.getElementById('signup-form').reset();
    document.getElementById('auth-error').textContent = '';
}

function showApp() {
    document.getElementById('auth').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');

    document.getElementById('user-name').textContent = user.name;
    document.getElementById('user-role').textContent = user.role;

    // Show approver tabs (manager, admin, hr)
    if (['manager', 'admin', 'hr'].includes(user.role)) {
        document.querySelectorAll('.manager-only').forEach(el => el.classList.remove('hidden'));
    }

    // Load data
    loadBalances();
    loadRequests();
    loadLeaveTypes();
    loadCalendar();

    if (['manager', 'admin', 'hr'].includes(user.role)) {
        loadPending();
        loadTeam();
    }
}

// ============ TABS ============

function switchTab(tabId) {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`.nav-btn[data-tab="${tabId}"]`).classList.add('active');

    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
}

// ============ DATA LOADING ============

async function loadBalances() {
    try {
        const res = await fetch(`${API}/balances`);
        const balances = await res.json();

        const html = balances.map(b => `
            <div class="card">
                <h3>${b.leave_type_name}</h3>
                <div class="value">${b.available}</div>
                <div class="total">of ${b.total_days} days</div>
            </div>
        `).join('');

        document.getElementById('balances').innerHTML = html || '<p class="empty">No balances</p>';
    } catch (e) { }
}

async function loadRequests() {
    try {
        const res = await fetch(`${API}/leaves`);
        const requests = await res.json();

        const tbody = document.querySelector('#requests-table tbody');

        if (requests.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty">No requests yet</td></tr>';
            return;
        }

        tbody.innerHTML = requests.map(r => `
            <tr>
                <td>${r.leave_type_name}</td>
                <td>${formatDate(r.start_date)}</td>
                <td>${formatDate(r.end_date)}</td>
                <td>${r.days}</td>
                <td><span class="status ${r.status}">${r.status}</span></td>
            </tr>
        `).join('');
    } catch (e) { }
}

async function loadLeaveTypes() {
    try {
        const res = await fetch(`${API}/leave-types`);
        const types = await res.json();

        document.getElementById('leave-type').innerHTML = types.map(t =>
            `<option value="${t.id}">${t.name}</option>`
        ).join('');
    } catch (e) { }
}

async function loadCalendar() {
    try {
        const res = await fetch(`${API}/calendar`);
        const events = await res.json();

        const container = document.getElementById('calendar-list');

        if (events.length === 0) {
            container.innerHTML = '<p class="empty">No approved leaves</p>';
            return;
        }

        container.innerHTML = events.map(e => `
            <div class="calendar-item">
                <div class="calendar-date">${formatDate(e.start_date)}</div>
                <div class="calendar-info">
                    <h4>${e.employee_name}</h4>
                    <p>${e.leave_type}</p>
                </div>
            </div>
        `).join('');
    } catch (e) { }
}

async function loadPending() {
    try {
        const res = await fetch(`${API}/pending`);
        const pending = await res.json();

        const container = document.getElementById('pending-list');

        if (pending.length === 0) {
            container.innerHTML = '<p class="empty">No pending requests</p>';
            return;
        }

        container.innerHTML = pending.map(p => {
            const isManagerRequest = p.employee_role === 'manager';
            const approvalStatus = isManagerRequest ? `
                <p class="approval-status">
                    <span class="${p.hr_approved ? 'approved' : 'pending'}">HR: ${p.hr_approved ? '✓' : '○'}</span>
                    <span class="${p.manager_approved ? 'approved' : 'pending'}">Manager: ${p.manager_approved ? '✓' : '○'}</span>
                </p>
            ` : '';

            return `
                <div class="approval-card ${isManagerRequest ? 'manager-request' : ''}">
                    <h4>${p.employee_name} ${isManagerRequest ? '<span class="badge">Manager</span>' : ''}</h4>
                    <p><strong>Type:</strong> ${p.leave_type_name}</p>
                    <p><strong>Dates:</strong> ${formatDate(p.start_date)} - ${formatDate(p.end_date)} (${p.days} days)</p>
                    <p><strong>Reason:</strong> ${p.reason || 'Not provided'}</p>
                    ${approvalStatus}
                    <div class="approval-actions">
                        <button class="btn-approve" onclick="approveLeave(${p.id})">Approve</button>
                        <button class="btn-reject" onclick="rejectLeave(${p.id})">Reject</button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) { console.error(e); }
}

async function loadTeam() {
    try {
        const res = await fetch(`${API}/my-team`);
        const team = await res.json();

        const container = document.getElementById('team-list');

        if (team.length === 0) {
            container.innerHTML = '<p class="empty">No team members assigned to you</p>';
            return;
        }

        container.innerHTML = team.map(m => `
            <div class="team-card">
                <div class="team-avatar">${m.name.charAt(0)}</div>
                <div class="team-info">
                    <h4>${m.name}</h4>
                    <p>${m.email}</p>
                </div>
            </div>
        `).join('');
    } catch (e) { }
}

// ============ LEAVE SUBMISSION ============

function calcDays() {
    const start = document.getElementById('start-date').value;
    const end = document.getElementById('end-date').value;

    if (start && end) {
        const days = Math.ceil((new Date(end) - new Date(start)) / (1000 * 60 * 60 * 24)) + 1;
        if (days > 0) document.getElementById('days').value = days;
    }
}

async function handleLeaveSubmit(e) {
    e.preventDefault();
    const msg = document.getElementById('apply-msg');

    const data = {
        leave_type_id: parseInt(document.getElementById('leave-type').value),
        start_date: document.getElementById('start-date').value,
        end_date: document.getElementById('end-date').value,
        days: parseInt(document.getElementById('days').value),
        reason: document.getElementById('reason').value
    };

    try {
        const res = await fetch(`${API}/leaves`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        const result = await res.json();

        if (!res.ok) {
            msg.textContent = result.error;
            msg.className = 'error';
            return;
        }

        msg.textContent = 'Request submitted successfully!';
        msg.className = 'success';
        document.getElementById('leave-form').reset();
        loadRequests();
        loadBalances();
    } catch (e) {
        msg.textContent = 'Failed to submit';
        msg.className = 'error';
    }
}

// ============ MANAGER ACTIONS ============

async function approveLeave(id) {
    const comment = prompt('Comment (optional):');

    const res = await fetch(`${API}/leaves/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment })
    });

    const result = await res.json();

    if (res.ok) {
        loadPending();
        loadCalendar();
    } else {
        alert(result.error || 'Failed to approve');
    }
}

async function rejectLeave(id) {
    const comment = prompt('Reason for rejection:');
    if (!comment) return;

    const res = await fetch(`${API}/leaves/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment })
    });

    if (res.ok) {
        loadPending();
    } else {
        alert('Failed to reject');
    }
}

// ============ UTILS ============

function formatDate(dateStr) {
    return new Date(dateStr).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
    });
}
