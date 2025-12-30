const pool = require('../db');
const auditService = require('./auditService');

function calculateDays(startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, days);
}

async function getBalances(userId) {
    const year = new Date().getFullYear();
    const result = await pool.query(`
        SELECT lb.*, lt.name as leave_type_name,
               lb.total_days - lb.used_days as available
        FROM leave_balances lb
        JOIN leave_types lt ON lb.leave_type_id = lt.id
        WHERE lb.user_id = $1 AND lb.year = $2
        ORDER BY lt.id
    `, [userId, year]);
    return result.rows;
}

async function getLeaveRequests(userId) {
    const result = await pool.query(`
        SELECT lr.*, lt.name as leave_type_name,
               lr.hr_approved, lr.manager_approved
        FROM leave_requests lr
        JOIN leave_types lt ON lr.leave_type_id = lt.id
        WHERE lr.user_id = $1
        ORDER BY lr.created_at DESC
    `, [userId]);
    return result.rows;
}

async function submitLeaveRequest(userId, { leave_type_id, start_date, end_date, reason }, actorIp) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const days = calculateDays(start_date, end_date);

        if (days > 30) {
            throw new Error('Leave request cannot exceed 30 days');
        }

        const overlap = await client.query(`
            SELECT id FROM leave_requests 
            WHERE user_id = $1 AND status IN ('pending', 'approved')
            AND ((start_date <= $2 AND end_date >= $2) OR
                 (start_date <= $3 AND end_date >= $3) OR
                 (start_date >= $2 AND end_date <= $3))
            FOR UPDATE
        `, [userId, start_date, end_date]);

        if (overlap.rows.length > 0) {
            throw new Error('You have overlapping leave dates');
        }

        const year = new Date(start_date).getFullYear();
        const balResult = await client.query(
            `SELECT total_days, used_days, total_days - used_days as available 
             FROM leave_balances 
             WHERE user_id = $1 AND leave_type_id = $2 AND year = $3
             FOR UPDATE`,
            [userId, leave_type_id, year]
        );

        if (balResult.rows.length === 0) {
            throw new Error('No leave balance found for this year');
        }

        if (balResult.rows[0].available < days) {
            throw new Error(`Insufficient balance. Available: ${balResult.rows[0].available} days`);
        }

        const userInfo = await client.query('SELECT role FROM users WHERE id = $1', [userId]);
        const isManager = userInfo.rows[0].role === 'manager';

        const result = await client.query(
            `INSERT INTO leave_requests 
             (user_id, leave_type_id, start_date, end_date, days, reason, hr_approved, manager_approved)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
            [userId, leave_type_id, start_date, end_date, days, reason, false, !isManager]
        );

        await client.query('COMMIT');

        await auditService.log({
            actorId: userId,
            entityType: 'leave_request',
            entityId: result.rows[0].id,
            action: 'create',
            newValue: result.rows[0],
            ipAddress: actorIp
        });

        return {
            id: result.rows[0].id,
            days,
            requiresMultiApproval: isManager
        };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function getPendingRequests(approverId, approverRole) {
    let query, params;

    if (approverRole === 'hr') {
        query = `
            SELECT lr.*, lt.name as leave_type_name, u.name as employee_name, u.role as employee_role,
                   lr.hr_approved, lr.manager_approved
            FROM leave_requests lr
            JOIN leave_types lt ON lr.leave_type_id = lt.id
            JOIN users u ON lr.user_id = u.id
            WHERE lr.status = 'pending' AND u.role = 'manager' AND lr.hr_approved = false
            ORDER BY lr.created_at ASC
        `;
        params = [];
    } else if (approverRole === 'manager') {
        query = `
            SELECT lr.*, lt.name as leave_type_name, u.name as employee_name, u.role as employee_role,
                   lr.hr_approved, lr.manager_approved
            FROM leave_requests lr
            JOIN leave_types lt ON lr.leave_type_id = lt.id
            JOIN users u ON lr.user_id = u.id
            WHERE lr.status = 'pending'
            AND (
                (u.manager_id = $1) OR 
                (u.role = 'manager' AND u.id != $1 AND lr.manager_approved = false)
            )
            ORDER BY lr.created_at ASC
        `;
        params = [approverId];
    } else {
        query = `
            SELECT lr.*, lt.name as leave_type_name, u.name as employee_name, u.role as employee_role,
                   lr.hr_approved, lr.manager_approved
            FROM leave_requests lr
            JOIN leave_types lt ON lr.leave_type_id = lt.id
            JOIN users u ON lr.user_id = u.id
            WHERE lr.status = 'pending'
            ORDER BY lr.created_at ASC
        `;
        params = [];
    }

    const result = await pool.query(query, params);
    return result.rows;
}

async function approveRequest(requestId, approverId, approverRole, comment, actorIp) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const reqResult = await client.query(`
            SELECT lr.*, u.role as requester_role, u.manager_id
            FROM leave_requests lr
            JOIN users u ON lr.user_id = u.id
            WHERE lr.id = $1 AND lr.status = 'pending'
            FOR UPDATE
        `, [requestId]);

        if (reqResult.rows.length === 0) {
            throw new Error('Request not found or already processed');
        }

        const request = reqResult.rows[0];
        const oldValue = { ...request };

        if (request.user_id === approverId) {
            throw new Error('Cannot approve your own request');
        }

        const isRequesterManager = request.requester_role === 'manager';

        if (isRequesterManager) {
            if (approverRole === 'hr') {
                if (request.manager_approver_id === approverId) {
                    throw new Error('Cannot provide both HR and manager approval');
                }
                await client.query(
                    'UPDATE leave_requests SET hr_approved = true, hr_approver_id = $1 WHERE id = $2',
                    [approverId, requestId]
                );
            } else if (approverRole === 'manager') {
                if (request.hr_approver_id === approverId) {
                    throw new Error('Cannot provide both HR and manager approval');
                }
                await client.query(
                    'UPDATE leave_requests SET manager_approved = true, manager_approver_id = $1 WHERE id = $2',
                    [approverId, requestId]
                );
            }

            const updated = await client.query(
                'SELECT hr_approved, manager_approved FROM leave_requests WHERE id = $1',
                [requestId]
            );

            if (updated.rows[0].hr_approved && updated.rows[0].manager_approved) {
                const year = new Date(request.start_date).getFullYear();

                await client.query(
                    `UPDATE leave_balances SET used_days = used_days + $1 
                     WHERE user_id = $2 AND leave_type_id = $3 AND year = $4`,
                    [request.days, request.user_id, request.leave_type_id, year]
                );

                await client.query(
                    `UPDATE leave_requests SET status = 'approved', comment = $1 WHERE id = $2`,
                    [comment || 'Approved', requestId]
                );

                await client.query('COMMIT');

                await auditService.log({
                    actorId: approverId,
                    entityType: 'leave_request',
                    entityId: requestId,
                    action: 'approve_final',
                    oldValue,
                    newValue: { status: 'approved', hr_approved: true, manager_approved: true },
                    ipAddress: actorIp
                });

                return { status: 'approved', message: 'Leave fully approved' };
            }

            await client.query('COMMIT');

            await auditService.log({
                actorId: approverId,
                entityType: 'leave_request',
                entityId: requestId,
                action: `approve_${approverRole}`,
                oldValue,
                newValue: updated.rows[0],
                ipAddress: actorIp
            });

            const pending = updated.rows[0].hr_approved ? 'manager' : 'HR';
            return { status: 'partial', message: `${approverRole.toUpperCase()} approval recorded. Waiting for ${pending} approval.` };

        } else {
            if (request.manager_id !== approverId && approverRole !== 'admin') {
                throw new Error('Only their manager can approve');
            }

            const year = new Date(request.start_date).getFullYear();

            await client.query(
                `UPDATE leave_balances SET used_days = used_days + $1 
                 WHERE user_id = $2 AND leave_type_id = $3 AND year = $4`,
                [request.days, request.user_id, request.leave_type_id, year]
            );

            await client.query(
                `UPDATE leave_requests SET status = 'approved', comment = $1, manager_approver_id = $2 WHERE id = $3`,
                [comment, approverId, requestId]
            );

            await client.query('COMMIT');

            await auditService.log({
                actorId: approverId,
                entityType: 'leave_request',
                entityId: requestId,
                action: 'approve',
                oldValue,
                newValue: { status: 'approved' },
                ipAddress: actorIp
            });

            return { status: 'approved', message: 'Leave approved' };
        }

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function rejectRequest(requestId, approverId, approverRole, comment, actorIp) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const reqResult = await client.query(`
            SELECT lr.*, u.role as requester_role, u.manager_id
            FROM leave_requests lr
            JOIN users u ON lr.user_id = u.id
            WHERE lr.id = $1 AND lr.status = 'pending'
            FOR UPDATE
        `, [requestId]);

        if (reqResult.rows.length === 0) {
            throw new Error('Request not found or already processed');
        }

        const request = reqResult.rows[0];

        if (request.user_id === approverId) {
            throw new Error('Cannot reject your own request');
        }

        const isRequesterManager = request.requester_role === 'manager';

        if (isRequesterManager) {
            if (!['hr', 'manager', 'admin'].includes(approverRole)) {
                throw new Error('Not authorized to reject this request');
            }
        } else {
            if (request.manager_id !== approverId && !['hr', 'admin'].includes(approverRole)) {
                throw new Error('Not authorized to reject this request');
            }
        }

        await client.query(
            `UPDATE leave_requests SET status = 'rejected', comment = $1 WHERE id = $2`,
            [comment || 'Rejected', requestId]
        );

        await client.query('COMMIT');

        await auditService.log({
            actorId: approverId,
            entityType: 'leave_request',
            entityId: requestId,
            action: 'reject',
            oldValue: { status: 'pending' },
            newValue: { status: 'rejected', comment },
            ipAddress: actorIp
        });

        return { message: 'Leave rejected' };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function getCalendar() {
    const result = await pool.query(`
        SELECT lr.id, lr.start_date, lr.end_date, u.name as employee_name, lt.name as leave_type
        FROM leave_requests lr
        JOIN users u ON lr.user_id = u.id
        JOIN leave_types lt ON lr.leave_type_id = lt.id
        WHERE lr.status = 'approved'
        AND lr.end_date >= CURRENT_DATE - INTERVAL '30 days'
        ORDER BY lr.start_date
    `);
    return result.rows;
}

async function initializeBalances(userId) {
    const year = new Date().getFullYear();
    const leaveTypes = await pool.query('SELECT id, days_per_year FROM leave_types');

    for (const lt of leaveTypes.rows) {
        await pool.query(
            `INSERT INTO leave_balances (user_id, leave_type_id, year, total_days, used_days) 
             VALUES ($1, $2, $3, $4, 0) ON CONFLICT DO NOTHING`,
            [userId, lt.id, year, lt.days_per_year]
        );
    }
}

module.exports = {
    calculateDays,
    getBalances,
    getLeaveRequests,
    submitLeaveRequest,
    getPendingRequests,
    approveRequest,
    rejectRequest,
    getCalendar,
    initializeBalances
};
