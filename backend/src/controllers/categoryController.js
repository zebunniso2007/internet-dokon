const { execute } = require('../config/db');

async function getAll(req, res, next) {
    try {
        const rows = await execute('SELECT id, name FROM categories ORDER BY name');
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

async function create(req, res, next) {
    try {
        const { name } = req.body;
        if (!name) return res.status(400).json({ message: 'name majburiy' });
        await execute('INSERT INTO categories (name) VALUES (?)', [name]);
        res.status(201).json({ message: 'Kategoriya qo\'shildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getAll, create };
