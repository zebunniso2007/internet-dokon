const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { execute } = require('../config/db');

function generateToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
}

// POST /api/auth/register
async function register(req, res, next) {
    try {
        const { full_name, email, password } = req.body;
        if (!full_name || !email || !password) {
            return res.status(400).json({ message: 'Barcha maydonlarni to\'ldiring' });
        }

        const existing = await execute('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(400).json({ message: 'Bu email allaqachon ro\'yxatdan o\'tgan' });
        }

        const hash = await bcrypt.hash(password, 10);
        const result = await execute(
            'INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)',
            [full_name, email, hash]
        );

        const newUser = { id: result.insertId, role: 'customer' };
        const token = generateToken(newUser);
        res.status(201).json({ token, user: { id: newUser.id, full_name, email, role: 'customer' } });
    } catch (err) {
        next(err);
    }
}

// POST /api/auth/login
async function login(req, res, next) {
    try {
        const { email, password } = req.body;
        const rows = await execute(
            'SELECT id, full_name, email, password_hash, role FROM users WHERE email = ?',
            [email]
        );
        const user = rows[0];
        if (!user) {
            return res.status(401).json({ message: 'Email yoki parol noto\'g\'ri' });
        }
        const match = await bcrypt.compare(password, user.password_hash);
        if (!match) {
            return res.status(401).json({ message: 'Email yoki parol noto\'g\'ri' });
        }
        const token = generateToken(user);
        res.json({
            token,
            user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role }
        });
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/become-seller
async function becomeSeller(req, res, next) {
    try {
        await execute("UPDATE users SET role = 'seller' WHERE id = ?", [req.user.id]);
        const rows = await execute('SELECT id, full_name, email, role FROM users WHERE id = ?', [req.user.id]);
        const user = rows[0];
        const token = generateToken(user);
        res.json({
            message: 'Siz endi sotuvchisiz!',
            token,
            user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role }
        });
    } catch (err) {
        next(err);
    }
}

module.exports = { register, login, becomeSeller };