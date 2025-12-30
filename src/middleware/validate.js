const { z } = require('zod');

const validate = (schema) => (req, res, next) => {
    try {
        req.body = schema.parse(req.body);
        next();
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({
                error: err.errors[0]?.message || 'Validation failed'
            });
        }
        next(err);
    }
};

const loginSchema = z.object({
    email: z.string().email('Invalid email format'),
    password: z.string().min(1, 'Password is required')
});

const signupSchema = z.object({
    name: z.string()
        .min(1, 'Name is required')
        .max(100)
        .regex(/^[a-zA-Z\s\-'.]+$/, 'Name can only contain letters, spaces, hyphens, apostrophes'),
    email: z.string().email('Invalid email format'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    manager_id: z.number().int().positive().optional()
});

const leaveRequestSchema = z.object({
    leave_type_id: z.number().int().positive('Invalid leave type'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid start date'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid end date'),
    reason: z.string().max(500).optional()
}).refine(data => {
    const start = new Date(data.start_date);
    const end = new Date(data.end_date);
    return end >= start;
}, { message: 'End date must be after start date' });

const approvalSchema = z.object({
    comment: z.string().max(500).optional()
});

module.exports = {
    validate,
    schemas: {
        login: loginSchema,
        signup: signupSchema,
        leaveRequest: leaveRequestSchema,
        approval: approvalSchema
    }
};
