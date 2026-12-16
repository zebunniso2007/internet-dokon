const express = require('express');
const cors = require('cors');
const errorHandler = require('./middleware/errorHandler');
const requestLog = require('./middleware/requestLog');
const healthRoutes = require('./routes/healthRoutes');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const { getUploadDir } = require('./config/uploads');

const app = express();

// Reverse proxy (nginx va h.k.) ortida req.ip to'g'ri bo'lishi uchun: TRUST_PROXY=1 (proxylar soni)
const trustProxy = parseInt(process.env.TRUST_PROXY, 10);
if (trustProxy > 0) app.set('trust proxy', trustProxy);

app.disable('x-powered-by');
app.use(requestLog);

// CORS: CORS_ORIGINS="https://a.uz,https://b.uz" bo'lsa faqat shular; bo'sh bo'lsa hammaga (development)
const corsOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
app.use(cors(corsOrigins.length ? { origin: corsOrigins } : undefined));
// Juda katta JSON tanalar 413 bilan rad etiladi
app.use(express.json({ limit: '100kb' }));

// Salomatlik tekshiruvi: autentifikatsiyasiz va tezlik cheklovisiz, lekin DB'ga bir vaqtda bitta so'rov
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/uploads', uploadRoutes);

// Yuklangan rasmlar: production'da ularni nginx beradi (deploy/nginx/uploads-location.conf.snippet).
// Development'da (lokal sinov uchun) Express beradi; xavfsiz sarlavhalar bilan.
if (process.env.NODE_ENV !== 'production') {
    app.use('/uploads', express.static(getUploadDir(), {
        dotfiles: 'ignore',
        index: false,
        redirect: false,
        setHeaders(res) {
            res.set('X-Content-Type-Options', 'nosniff');
            res.set('Content-Disposition', 'inline');
            res.set('Content-Security-Policy', "default-src 'none'");
        }
    }));
}

app.get('/', (req, res) => res.json({ message: 'Internet do\'kon API (MySQL) ishlayapti' }));

// Noma'lum yo'l: JSON 404 (Express'ning HTML sahifasi o'rniga)
app.use((req, res) => res.status(404).json({ message: 'Topilmadi' }));

app.use(errorHandler);

module.exports = app;
