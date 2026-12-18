// Sozlama: backend (API) manzili. Odatda hech narsa o'zgartirish shart emas.
// - Lokal statik server (python3 -m http.server 8080 yoki VS Code Live Server 5500):
//   qiymat bo'sh bo'ladi va api.js http://<joriy host>:5000/api manzilini ishlatadi.
// - Boshqa hamma holatda (server, nginx): '/api' (bitta domen, reverse proxy).
// Backend alohida domenda bo'lsa, shu yerga to'liq manzil yozing: 'https://api.dokon.uz/api'.
window.DOKON_API_BASE = ['8080', '5500', '5501'].includes(window.location.port) ? '' : '/api';
